// The relay fallback's keys (sync/peer.dart, in step with js/p2p.js): fetched from the site's
// api/turn, STUN first in the list, kept in memory, and null whenever anything is wrong.
import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sgbus_timings/sync/peer.dart';

const _turn = [
  {'urls': 'stun:stun.cloudflare.com:3478'},
  {
    'urls': ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
    'username': 'u',
    'credential': 'c',
  },
];

void main() {
  late List<http.Request> seen;

  void answer(http.Response Function(http.Request r) f) {
    seen = [];
    P2P.httpClient = () => MockClient((r) async {
          seen.add(r);
          return f(r);
        });
  }

  setUp(P2P.clearRelayCache);
  tearDownAll(() {
    P2P.httpClient = http.Client.new;
    P2P.clearRelayCache();
  });

  test('posts with the site origin, and merges STUN with the relay servers', () async {
    answer((r) => http.Response(jsonEncode({'iceServers': _turn, 'ttl': 14400}), 200));
    final list = await P2P.getRelayIceServers();
    expect(seen, hasLength(1));
    expect(seen.single.method, 'POST');
    expect(seen.single.url.toString(), 'https://sgbus.uwuapps.org/api/turn');
    expect(seen.single.headers['Origin'], 'https://sgbus.uwuapps.org');
    expect(seen.single.headers['Content-Type'], contains('application/json'));
    expect(seen.single.body, '{}');
    expect(list, isNotNull);
    expect(list!.take(2).toList(), P2P.stunServers);
    expect(list.length, 2 + _turn.length);
    expect(P2P.hasTurn(list), isTrue);
  });

  test('keeps the keys in memory instead of asking again', () async {
    answer((r) => http.Response(jsonEncode({'iceServers': _turn, 'ttl': 14400}), 200));
    final a = await P2P.getRelayIceServers();
    final b = await P2P.getRelayIceServers();
    expect(seen, hasLength(1));
    expect(b, same(a));
  });

  test('asks again once they are within 10 minutes of expiring', () async {
    answer((r) => http.Response(jsonEncode({'iceServers': _turn, 'ttl': 500}), 200));
    await P2P.getRelayIceServers();
    await P2P.getRelayIceServers();
    expect(seen, hasLength(2));
  });

  for (final code in [403, 429, 503, 502]) {
    test('null on a $code', () async {
      answer((r) => http.Response('{"error":"x"}', code));
      expect(await P2P.getRelayIceServers(), isNull);
    });
  }

  test('null on an exception', () async {
    P2P.httpClient = () => MockClient((r) async => throw http.ClientException('offline'));
    expect(await P2P.getRelayIceServers(), isNull);
  });

  test('null on a timeout', () async {
    P2P.httpClient = () => MockClient((r) => Completer<http.Response>().future);
    expect(await P2P.getRelayIceServers().timeout(const Duration(seconds: 8)), isNull);
  });

  test('null on bad JSON, or a list with no turn URL', () async {
    answer((r) => http.Response('not json', 200));
    expect(await P2P.getRelayIceServers(), isNull);
    answer((r) => http.Response(jsonEncode({'iceServers': [_turn.first], 'ttl': 14400}), 200));
    expect(await P2P.getRelayIceServers(), isNull);
    answer((r) => http.Response(jsonEncode({'ttl': 14400}), 200));
    expect(await P2P.getRelayIceServers(), isNull);
  });

  test('hasTurn', () {
    expect(P2P.hasTurn(P2P.stunServers), isFalse);
    expect(P2P.hasTurn(const []), isFalse);
    expect(P2P.hasTurn(const [{'urls': 'turn:a.example:3478'}]), isTrue);
    expect(P2P.hasTurn(const [{'urls': 'turns:a.example:443'}]), isTrue);
    expect(P2P.hasTurn(const [{'urls': ['stun:a.example', 'turn:a.example']}]), isTrue);
  });
}
