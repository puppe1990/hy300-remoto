import android.media.AudioFormat;
import android.media.AudioRecord;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Captura REMOTE_SUBMIX em estéreo s16le 48 kHz e transmite cru no stdout (rodar como root).
 * Leitura bloqueante em thread separada; quando o projetor fica em silêncio (sem dados), a thread
 * principal injeta silêncio em tempo real: mantém o stream HTTP vivo e detecta a desconexão.
 */
public class AudioCapture {
  private static final int SOURCE_REMOTE_SUBMIX = 8;
  private static final int RATE = 48000;
  private static final int CHANNELS = AudioFormat.CHANNEL_IN_STEREO;
  private static final int ENCODING = AudioFormat.ENCODING_PCM_16BIT;
  private static final int FRAME_BYTES = 4;
  private static final int CHUNK = 4096;
  private static final int BUFFER = 16384;
  private static final long BYTE_RATE = RATE * FRAME_BYTES;
  private static final long SILENCE_AFTER_MS = 250;
  private static final long IDLE_SLICE_MS = 20;
  private static final int IDLE_SLICE_BYTES = (int) (BYTE_RATE * IDLE_SLICE_MS / 1000);
  private static final long IDLE_SLICE_NS = IDLE_SLICE_MS * 1_000_000L;

  private static final Object WRITE_LOCK = new Object();
  private static final byte[] SILENCE = new byte[IDLE_SLICE_BYTES];
  private static volatile long lastAudioMs;
  private static volatile boolean closed;
  private static volatile int readError;

  public static void main(String[] args) throws Exception {
    AudioRecord rec = createRecord();
    OutputStream out = new FileOutputStream(FileDescriptor.out);
    lastAudioMs = nowMs();
    rec.startRecording();
    Thread reader = new Thread(() -> readLoop(rec, out), "hy300-audio-reader");
    reader.setDaemon(true);
    reader.start();
    int exit = 0;
    try {
      silenceLoop(out);
      if (readError != 0) {
        System.err.println("captura de áudio falhou: AudioRecord.read=" + readError);
        exit = 3;
      }
    } catch (Exception err) {
      if (!closedPipe(err)) {
        System.err.println("captura de áudio falhou: " + err);
        exit = 3;
      }
      closed = true;
    } finally {
      rec.release();
    }
    System.exit(exit);
  }

  private static AudioRecord createRecord() {
    int min = AudioRecord.getMinBufferSize(RATE, CHANNELS, ENCODING);
    AudioRecord rec =
        new AudioRecord(SOURCE_REMOTE_SUBMIX, RATE, CHANNELS, ENCODING, Math.max(min, BUFFER));
    if (rec.getState() == AudioRecord.STATE_INITIALIZED) return rec;
    int state = rec.getState();
    rec.release();
    System.err.println(
        "AudioRecord REMOTE_SUBMIX não inicializou (estado="
            + state
            + "; rode como root via su 0)");
    System.exit(2);
    return null;
  }

  private static void readLoop(AudioRecord rec, OutputStream out) {
    byte[] buf = new byte[CHUNK];
    while (!closed) {
      int n = rec.read(buf, 0, buf.length);
      if (closed) return;
      if (n < 0) {
        readError = n;
        closed = true;
        return;
      }
      if (n == 0) continue;
      lastAudioMs = nowMs();
      if (!writeChunk(out, buf, n)) return;
    }
  }

  private static void silenceLoop(OutputStream out) throws Exception {
    long nextSilenceNs = 0;
    while (!closed) {
      long now = System.nanoTime();
      if (nowMs() - lastAudioMs < SILENCE_AFTER_MS) {
        nextSilenceNs = 0;
        Thread.sleep(IDLE_SLICE_MS);
        continue;
      }
      if (nextSilenceNs == 0) nextSilenceNs = now;
      if (now >= nextSilenceNs) {
        if (!writeChunk(out, SILENCE, SILENCE.length)) return;
        nextSilenceNs = now + IDLE_SLICE_NS;
        continue;
      }
      long waitMs = Math.max(1, (nextSilenceNs - now) / 1_000_000L);
      Thread.sleep(waitMs);
    }
  }

  private static boolean writeChunk(OutputStream out, byte[] buf, int length) {
    synchronized (WRITE_LOCK) {
      if (closed) return false;
      try {
        out.write(buf, 0, length);
        return true;
      } catch (Exception err) {
        closed = true;
        return false;
      }
    }
  }

  private static long nowMs() {
    return System.nanoTime() / 1_000_000L;
  }

  private static boolean closedPipe(Exception err) {
    String text = String.valueOf(err.getMessage()).toLowerCase();
    return text.contains("broken pipe") || text.contains("closed");
  }
}
