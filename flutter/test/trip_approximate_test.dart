// A trip on approximate location, all the Google Play app has: fixes about 2 km out can't follow a
// ride, so your bus's own position on LTA's arrivals does (Trip.onBuses), or else the clock, and
// I'm here on the timeline (Trip.imHere) says where you are, for a trip started on the way too.
import 'package:flutter_test/flutter_test.dart';
import 'package:sgbus_timings/data/location.dart';
import 'package:sgbus_timings/data/store.dart';
import 'package:sgbus_timings/data/when.dart';
import 'package:sgbus_timings/features/trips/trip.dart';
import 'package:sgbus_timings/native/native_bridge.dart';

// Stops about 400 m apart along a straight road north.
final _pts = [for (var i = 0; i < 8; i++) [1.30 + i * 0.0036, 103.80]];
final _names = [for (var i = 0; i < 8; i++) 'S$i'];

TripLeg _bus() => TripLeg(kind: 'bus', label: 'Bus 14', to: 'End', points: _pts, names: _names, minutes: 14);
TripLeg _walk() => TripLeg(kind: 'walk', label: 'Walk', to: 'S0', points: [[1.2970, 103.80], _pts[0]], names: const ['Home', 'S0'], minutes: 5);

var _now = DateTime.utc(2026, 10, 30, 1);
void _later(int seconds) => _now = _now.add(Duration(seconds: seconds));

Future<void> _start(List<TripLeg> legs) async {
  Store.memory();
  Native.available = false;
  Locate.fake = Fix(_pts[0][0], _pts[0][1]);
  _now = DateTime.utc(2026, 10, 30, 1);
  When.now = () => _now;
  Trip.I.paceState = null;
  await Trip.I.start(title: 'A trip', legs: legs);
}

// As Android gives an app with approximate location only: at least 2 km out.
void _rough(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 2000));
void _good(List<double> p) => Trip.I.onFix(Fix(p[0], p[1], accuracy: 10));
void _tick() => Trip.I.debugTick();

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() => Trip.I.stop());

  group('approximate location', () {
    test('only rough fixes: going by the clock, which moves a bus on as with no location', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      expect(Trip.I.roughOnly, isTrue);
      expect(Trip.I.byClock, isTrue);
      for (var i = 0; i < 6; i++) {
        _later(60);
        _rough(_pts[0]);
        _tick();
      }
      expect(Trip.I.boarded, isTrue, reason: 'the clock can\'t wait for a boarding it will never see');
      expect(Trip.I.pos, greaterThan(1));
    });

    test('a good fix takes over again', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(20);
      _good(_pts[0]);
      expect(Trip.I.roughOnly, isFalse);
      expect(Trip.I.byClock, isFalse);
    });

    test('one rough fix among good ones changes nothing', () async {
      await _start([_bus()]);
      _good(_pts[0]);
      _later(10);
      _rough(_pts[0]);
      expect(Trip.I.roughOnly, isFalse);
      _later(30);
      _tick();
      expect(Trip.I.boarded, isFalse, reason: 'still waiting at the stop');
    });
  });

  group("I'm here", () {
    test('a stop on the ride you\'re on: on board there, and the clock goes on from it', () async {
      await _start([_bus()]);
      _rough(_pts[2]);
      Trip.I.imHere(0, 3);
      expect(Trip.I.pos, 3);
      expect(Trip.I.boarded, isTrue);
      expect(Trip.I.times[0]?.boardAt, isNotNull);
      _later(120);
      _tick();
      // 2 min per stop.
      expect(Trip.I.pos, closeTo(4, 0.05));
    });

    test('started on the way: past the walk, onto the bus', () async {
      await _start([_walk(), _bus()]);
      Trip.I.imHere(1, 2);
      expect(Trip.I.leg, 1);
      expect(Trip.I.pos, 2);
      expect(Trip.I.boarded, isTrue);
    });

    test('a ride\'s first stop: waiting for it', () async {
      await _start([_walk(), _bus()]);
      Trip.I.imHere(1, 0);
      expect(Trip.I.leg, 1);
      expect(Trip.I.pos, 0);
      expect(Trip.I.boarded, isFalse);
    });

    test('back before the alert\'s stop: it can go off again', () async {
      await _start([_bus()]);
      Trip.I.imHere(0, 6);
      expect(Trip.I.alerted, contains(0));
      Trip.I.imHere(0, 2);
      expect(Trip.I.pos, 2);
      expect(Trip.I.alerted, isEmpty);
    });

    test('a good fix still puts it right', () async {
      await _start([_bus()]);
      _good(_pts[0]);
      Trip.I.imHere(0, 5);
      _later(20);
      _good(_pts[2]);
      expect(Trip.I.pos, closeTo(2, 0.1));
    });

    test('not on a walk, an earlier part, nor the end of the trip', () async {
      await _start([_walk(), _bus()]);
      Trip.I.imHere(0, 1);
      expect(Trip.I.leg, 0, reason: 'a walk');
      Trip.I.imHere(1, 7);
      expect(Trip.I.leg, 0, reason: 'the end of the trip is End trip\'s');
      Trip.I.imHere(1, 3);
      Trip.I.imHere(0, 0);
      expect(Trip.I.leg, 1, reason: 'an earlier part');
    });
  });

  group('following your bus', () {
    // Where LTA has a bus, so many stops along the leg.
    List<double> bus(double along) {
      final i = along.floor().clamp(0, _pts.length - 2);
      final f = along - i;
      return [_pts[i][0] + (_pts[i + 1][0] - _pts[i][0]) * f, _pts[i][1]];
    }

    test('waiting: the bus that has just left your stop took you, and it\'s followed', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(60);
      Trip.I.onBuses([bus(0.4), bus(4)]);
      expect(Trip.I.boarded, isTrue);
      expect(Trip.I.pos, closeTo(0.4, 0.01));
      expect(Trip.I.followingBus, isTrue);
      _later(30);
      Trip.I.onBuses([bus(0.7), bus(4.2)]);
      expect(Trip.I.pos, closeTo(0.7, 0.01));
    });

    test('a bus that left before you got there didn\'t take you', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      Trip.I.onBuses([bus(1)]);
      expect(Trip.I.boarded, isFalse);
      expect(Trip.I.pos, 0);
    });

    test('on board: the bus nearest where the clock has you, back as well as on', () async {
      await _start([_bus()]);
      _rough(_pts[3]);
      Trip.I.imHere(0, 2);
      // 2 min a stop: the clock has you at stop 5, and alerted.
      _later(360);
      _tick();
      expect(Trip.I.pos, closeTo(5, 0.05));
      expect(Trip.I.alerted, contains(0));
      Trip.I.onBuses([bus(3.5), bus(0.2)]);
      expect(Trip.I.pos, closeTo(3.5, 0.01));
      expect(Trip.I.alerted, isEmpty, reason: 'before the alert\'s stop again');
    });

    test('the bus it follows, not one ahead of it', () async {
      await _start([_bus()]);
      _rough(_pts[3]);
      Trip.I.imHere(0, 3);
      _later(30);
      Trip.I.onBuses([bus(3.1)]);
      _later(120);
      Trip.I.onBuses([bus(4.0), bus(6.4)]);
      expect(Trip.I.pos, closeTo(4, 0.01));
    });

    test('nearly there and gone from the arrivals: there, with the last call', () async {
      await _start([_bus()]);
      _rough(_pts[5]);
      Trip.I.imHere(0, 5);
      _later(30);
      Trip.I.onBuses([bus(6.3)]);
      expect(Trip.I.nowAlerted, contains(0));
      _later(60);
      Trip.I.onBuses([]);
      expect(Trip.I.arrived, isTrue);
    });

    test('a bus well outside your approximate location isn\'t yours', () async {
      await _start([_bus()]);
      // About 4 km south of the first stop.
      _rough([1.264, 103.80]);
      Trip.I.imHere(0, 5);
      _later(30);
      Trip.I.onBuses([bus(4)]);
      expect(Trip.I.followingBus, isFalse);
    });

    test('with a good fix, the location follows you, not LTA', () async {
      await _start([_bus()]);
      _good(_pts[0]);
      _later(60);
      Trip.I.onBuses([bus(0.4)]);
      expect(Trip.I.boarded, isFalse);
      expect(Trip.I.followingBus, isFalse);
    });
  });

  group('On the bus?', () {
    List<double> bus(double along) => [_pts[0][0] + (_pts[1][0] - _pts[0][0]) * along, _pts[0][1]];

    test('a bus taken as boarded on a guess is asked about, and no answer is yes', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(60);
      Trip.I.onBuses([bus(0.4)]);
      expect(Trip.I.asking, isTrue);
      expect(Trip.I.askText(), contains('Bus 14'));
      _later(200);
      expect(Trip.I.asking, isFalse);
      expect(Trip.I.boarded, isTrue);
    });

    test('Not this one: waiting again, and the bus that left isn\'t taken again', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(60);
      Trip.I.onBuses([bus(0.4)]);
      Trip.I.notThisOne();
      expect(Trip.I.boarded, isFalse);
      expect(Trip.I.pos, 0);
      expect(Trip.I.asking, isFalse);
      _later(30);
      Trip.I.onBuses([bus(0.7)]);
      expect(Trip.I.boarded, isFalse);
    });

    test('Yes: no longer asked', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(60);
      Trip.I.onBuses([bus(0.4)]);
      Trip.I.onBoardYes();
      expect(Trip.I.asking, isFalse);
      expect(Trip.I.boarded, isTrue);
    });

    test('the clock boarding a bus is asked about too, but never a train', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      _later(60);
      _tick();
      expect(Trip.I.boarded, isTrue);
      expect(Trip.I.asking, isTrue);
      await Trip.I.stop();
      await _start([TripLeg(kind: 'train', label: 'EW Line', to: 'End', points: _pts, names: _names, minutes: 14)]);
      _rough(_pts[0]);
      _later(60);
      _tick();
      expect(Trip.I.asking, isFalse);
    });

    test('I\'m here and a good fix put it right without asking', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      Trip.I.imHere(0, 3);
      expect(Trip.I.asking, isFalse);
    });
  });

  group("when I'm here shows", () {
    test('approximate location: straight away', () async {
      await _start([_bus()]);
      _rough(_pts[0]);
      expect(Trip.I.offerHere, isTrue);
    });

    test('precise location: not at the start, only after a minute with no fix', () async {
      await _start([_bus()]);
      expect(Trip.I.offerHere, isFalse);
      _later(30);
      _good(_pts[0]);
      _later(50);
      expect(Trip.I.offerHere, isFalse);
      _later(20);
      expect(Trip.I.offerHere, isTrue);
    });
  });
}
