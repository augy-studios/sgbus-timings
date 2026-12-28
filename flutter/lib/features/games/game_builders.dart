// Each game's widget, by id (docs/mini-games-spec.md).
import 'package:material_ui/material_ui.dart';

import 'game_2048.dart';
import 'game_blocks.dart';
import 'game_flow.dart';
import 'game_lines.dart';
import 'game_livewire.dart';
import 'game_pairs.dart';
import 'game_queens.dart';
import 'game_snake.dart';
import 'game_stack.dart';
import 'game_station.dart';
import 'game_wordrain.dart';
import 'games.dart';

final Map<String, Widget Function(MiniGameHost)> miniGameBuilders = {
  '2048': build2048Game,
  'snake': buildSnakeGame,
  'stack': buildStackGame,
  'blocks': buildBlocksGame,
  'pairs': buildPairsGame,
  'station': buildStationGame,
  'lines': buildLinesGame,
  'wordrain': buildWordrainGame,
  'livewire': buildLivewireGame,
  'flow': buildFlowGame,
  'queens': buildQueensGame,
};
