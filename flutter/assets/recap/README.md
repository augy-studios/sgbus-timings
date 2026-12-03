# Your year in a video: the song

The year recap video (`lib/features/trips/recap.dart`) plays over a song, from its start:

- `song.m4a`: the whole song, AAC in an MP4 file. Android copies it into the video up to the
  video's end, and plays it back in the window so the last page stays while the song plays on.
- `song-bars.txt`: the five bars in the "now playing" pill at the top. The first line is
  `5 30` (5 bars, 30 frames a second), then one digit, 0 to z, for each bar in each frame.

The website has the same two files, as `main-site/audio/recap-song.m4a` and
`recap-song-bars.txt` (`js/recap.js`). Keep both pairs the same: `test/recap_test.dart` checks it.
The song's name and artist are `Recap.song` here and `SONG` in `js/recap.js`.

To change the song, encode it as AAC (`ffmpeg -i song.mp3 -vn -c:a aac -b:a 128k song.m4a`), work
out its bars (a mel spectrogram at 30 frames a second, in five bands from low to high, each scaled
0 to 35), and update the name in both places. If either file is missing, the video is silent and
the pill isn't drawn.
