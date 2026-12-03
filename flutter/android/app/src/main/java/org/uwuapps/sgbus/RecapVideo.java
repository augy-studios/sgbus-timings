/*
 * Your year in a video (lib/features/trips/recap.dart, the site's js/recap.js): the frames Dart
 * draws, encoded here as an MP4 (H.264), with the beat's AAC copied in when the app has it.
 *
 * Dart draws each frame and writes it, as raw RGBA, to a file in the cache; frame() reads it,
 * turns it into the encoder's YUV 4:2:0 and queues it at its own time (index / fps), so the video
 * keeps time however long each frame took to draw. finish() ends the stream, copies the beat in,
 * from audioStartMs into it (Recap.songStartMs) for the video's length, and hands back the file,
 * in the cache's shared/ folder for the share sheet (SgBusPlugin.recapShare,
 * res/xml/share_paths.xml). One video at a time.
 */
package org.uwuapps.sgbus;

import android.content.Context;
import android.graphics.ImageFormat;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;

final class RecapVideo {
    private static final String MIME = MediaFormat.MIMETYPE_VIDEO_AVC;
    private static final long TIMEOUT_US = 10_000;
    private static RecapVideo current;

    private final int width;
    private final int height;
    private final int fps;
    private final long durationUs;
    private final File out;
    private final String audioPath;
    private final long audioStartUs;
    private final MediaCodec codec;
    private final MediaMuxer muxer;
    private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
    private final byte[] rgba;
    private int videoTrack = -1;
    private int audioTrack = -1;
    private MediaExtractor audio;
    private boolean started;

    private RecapVideo(Context c, int width, int height, int fps, long durationMs, String name, String audioPath, long audioStartMs) throws IOException {
        this.width = width;
        this.height = height;
        this.fps = fps;
        this.durationUs = durationMs * 1000;
        this.audioPath = audioPath;
        this.audioStartUs = Math.max(0, audioStartMs) * 1000;
        File dir = new File(c.getCacheDir(), "shared");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no folder");
        out = new File(dir, name);
        rgba = new byte[width * height * 4];
        MediaFormat format = MediaFormat.createVideoFormat(MIME, width, height);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
        format.setInteger(MediaFormat.KEY_BIT_RATE, Math.max(2_000_000, width * height * fps / 6));
        format.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        codec = MediaCodec.createEncoderByType(MIME);
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        codec.start();
        muxer = new MediaMuxer(out.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        // The beat, if there is one: its track is added now, before the muxer starts.
        if (audioPath != null && new File(audioPath).isFile()) {
            try {
                audio = new MediaExtractor();
                audio.setDataSource(audioPath);
                for (int i = 0; i < audio.getTrackCount(); i++) {
                    MediaFormat f = audio.getTrackFormat(i);
                    String mime = f.getString(MediaFormat.KEY_MIME);
                    if (mime != null && mime.startsWith("audio/mp4a")) {
                        audio.selectTrack(i);
                        audioTrack = muxer.addTrack(f);
                        break;
                    }
                }
                if (audioTrack < 0) {
                    audio.release();
                    audio = null;
                }
            } catch (IOException | RuntimeException e) {
                if (audio != null) audio.release();
                audio = null;
                audioTrack = -1;
            }
        }
    }

    static synchronized void start(Context c, int width, int height, int fps, long durationMs, String name, String audioPath, long audioStartMs) throws IOException {
        cancel();
        current = new RecapVideo(c, width, height, fps, durationMs, name, audioPath, audioStartMs);
    }

    // Frame `index`, from the RGBA file Dart wrote.
    static synchronized void frame(String path, int index) throws IOException {
        if (current == null) throw new IOException("not started");
        current.add(path, index);
    }

    static synchronized File finish() throws IOException {
        if (current == null) throw new IOException("not started");
        RecapVideo v = current;
        current = null;
        try {
            return v.end();
        } finally {
            v.release();
        }
    }

    static synchronized void cancel() {
        if (current != null) {
            current.release();
            current.out.delete();
            current = null;
        }
    }

    private void add(String path, int index) throws IOException {
        try (FileInputStream in = new FileInputStream(path)) {
            int got = 0;
            while (got < rgba.length) {
                int n = in.read(rgba, got, rgba.length - got);
                if (n < 0) throw new IOException("short frame");
                got += n;
            }
        }
        int slot;
        while ((slot = codec.dequeueInputBuffer(TIMEOUT_US)) < 0) drain(false);
        Image image = codec.getInputImage(slot);
        if (image == null || image.getFormat() != ImageFormat.YUV_420_888) throw new IOException("no input image");
        toYuv(image);
        codec.queueInputBuffer(slot, 0, width * height * 3 / 2, index * 1_000_000L / fps, 0);
        drain(false);
    }

    // RGBA to the encoder's YUV 4:2:0 (BT.601, limited range), into whatever layout it gave.
    private void toYuv(Image image) {
        Image.Plane[] planes = image.getPlanes();
        ByteBuffer y = planes[0].getBuffer();
        ByteBuffer u = planes[1].getBuffer();
        ByteBuffer v = planes[2].getBuffer();
        int yRow = planes[0].getRowStride(), yPix = planes[0].getPixelStride();
        int uRow = planes[1].getRowStride(), uPix = planes[1].getPixelStride();
        int vRow = planes[2].getRowStride(), vPix = planes[2].getPixelStride();
        for (int row = 0; row < height; row++) {
            int src = row * width * 4;
            int dst = row * yRow;
            for (int col = 0; col < width; col++, src += 4) {
                int r = rgba[src] & 255, g = rgba[src + 1] & 255, b = rgba[src + 2] & 255;
                y.put(dst + col * yPix, (byte) (((66 * r + 129 * g + 25 * b + 128) >> 8) + 16));
            }
        }
        for (int row = 0; row < height / 2; row++) {
            for (int col = 0; col < width / 2; col++) {
                int src = ((row * 2) * width + col * 2) * 4;
                int r = rgba[src] & 255, g = rgba[src + 1] & 255, b = rgba[src + 2] & 255;
                u.put(row * uRow + col * uPix, (byte) (((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128));
                v.put(row * vRow + col * vPix, (byte) (((112 * r - 94 * g - 18 * b + 128) >> 8) + 128));
            }
        }
    }

    // What the encoder has made, into the muxer; with `end`, until it's all out.
    private void drain(boolean end) {
        while (true) {
            int i = codec.dequeueOutputBuffer(info, TIMEOUT_US);
            if (i == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!end) return;
                continue;
            }
            if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                videoTrack = muxer.addTrack(codec.getOutputFormat());
                muxer.start();
                started = true;
                continue;
            }
            if (i < 0) continue;
            ByteBuffer data = codec.getOutputBuffer(i);
            boolean config = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
            if (data != null && info.size > 0 && !config && started) {
                data.position(info.offset);
                data.limit(info.offset + info.size);
                muxer.writeSampleData(videoTrack, data, info);
            }
            codec.releaseOutputBuffer(i, false);
            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
        }
    }

    private File end() throws IOException {
        int slot;
        while ((slot = codec.dequeueInputBuffer(TIMEOUT_US)) < 0) drain(false);
        codec.queueInputBuffer(slot, 0, 0, durationUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
        drain(true);
        if (!started) throw new IOException("nothing encoded");
        // The beat, from audioStartUs into it, for the video's length, its times moved to the video's
        // start. Every AAC frame stands alone, so it can start on any of them.
        if (audio != null) {
            ByteBuffer buffer = ByteBuffer.allocate(256 * 1024);
            MediaCodec.BufferInfo a = new MediaCodec.BufferInfo();
            if (audioStartUs > 0) audio.seekTo(audioStartUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            while (true) {
                int n = audio.readSampleData(buffer, 0);
                long t = audio.getSampleTime() - audioStartUs;
                if (n < 0 || t > durationUs) break;
                if (t < 0) {
                    audio.advance();
                    continue;
                }
                a.set(0, n, t, (audio.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
                muxer.writeSampleData(audioTrack, buffer, a);
                audio.advance();
            }
        }
        muxer.stop();
        return out;
    }

    private void release() {
        try { codec.stop(); } catch (RuntimeException ignored) { /* already */ }
        codec.release();
        try { if (started) muxer.stop(); } catch (RuntimeException ignored) { /* stopped in end() */ }
        muxer.release();
        if (audio != null) audio.release();
    }
}
