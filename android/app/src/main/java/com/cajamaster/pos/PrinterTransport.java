package com.cajamaster.pos;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.util.Log;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.UUID;

/**
 * Raw byte transport to thermal printers (ESC/POS):
 *  - classic Bluetooth SPP (RFCOMM), used by most portable 58/80 mm printers;
 *  - raw TCP (port 9100) for Wi-Fi / Ethernet printers.
 * All methods block: call them from a background thread.
 */
// Bluetooth permission (BLUETOOTH_CONNECT) is checked by CajaNativePlugin before calling in.
@SuppressLint("MissingPermission")
final class PrinterTransport {

    private static final String TAG = "CajaMaster_Printer";
    /** Standard Serial Port Profile UUID. */
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private PrinterTransport() {}

    static BluetoothAdapter getAdapter(Context context) {
        BluetoothManager bm = (BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE);
        return bm != null ? bm.getAdapter() : null;
    }

    /** Sends bytes to a paired classic Bluetooth printer. */
    static void sendBluetooth(Context context, String address, byte[] data) throws Exception {
        BluetoothAdapter adapter = getAdapter(context);
        if (adapter == null) throw new IOException("Este teléfono no tiene Bluetooth");
        if (!adapter.isEnabled()) throw new IOException("El Bluetooth del teléfono está apagado");
        if (!BluetoothAdapter.checkBluetoothAddress(address)) {
            throw new IOException("Dirección Bluetooth no válida: " + address);
        }
        try {
            adapter.cancelDiscovery(); // discovery slows down / breaks RFCOMM connections
        } catch (SecurityException ignored) {}

        BluetoothDevice device = adapter.getRemoteDevice(address);
        BluetoothSocket socket = openSppSocket(device);
        try {
            OutputStream out = socket.getOutputStream();
            writeChunked(out, data, 512, 10);
            // Give the printer time to receive the last bytes before the link closes
            Thread.sleep(Math.min(3000, 400 + data.length / 8));
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {}
        }
    }

    private static BluetoothSocket openSppSocket(BluetoothDevice device) throws IOException {
        IOException last = null;

        // 1. Secure SPP (standard)
        BluetoothSocket s = null;
        try {
            s = device.createRfcommSocketToServiceRecord(SPP_UUID);
            s.connect();
            return s;
        } catch (IOException e) {
            last = e;
            closeQuietly(s);
        }

        // 2. Insecure SPP (printers paired without PIN)
        s = null;
        try {
            s = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
            s.connect();
            return s;
        } catch (IOException e) {
            last = e;
            closeQuietly(s);
        }

        // 3. Channel 1 directly (printers with a broken SDP record)
        s = null;
        try {
            Method m = device.getClass().getMethod("createRfcommSocket", int.class);
            s = (BluetoothSocket) m.invoke(device, 1);
            if (s != null) {
                s.connect();
                return s;
            }
        } catch (Exception e) {
            Log.w(TAG, "RFCOMM channel 1 fallback failed", e);
            if (e instanceof IOException) last = (IOException) e;
            closeQuietly(s);
        }

        throw new IOException("No se pudo conectar con la impresora"
                + (last != null && last.getMessage() != null ? " (" + last.getMessage() + ")" : ""));
    }

    /** Sends bytes to a network printer over raw TCP (usually port 9100). */
    static void sendTcp(String host, int port, byte[] data, int timeoutMs) throws Exception {
        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(host, port), timeoutMs);
            socket.setSoTimeout(timeoutMs);
            OutputStream out = socket.getOutputStream();
            writeChunked(out, data, 4096, 0);
            Thread.sleep(250);
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {}
        }
    }

    private static void writeChunked(OutputStream out, byte[] data, int chunk, int pauseMs)
            throws IOException, InterruptedException {
        for (int i = 0; i < data.length; i += chunk) {
            out.write(data, i, Math.min(chunk, data.length - i));
            out.flush();
            if (pauseMs > 0) Thread.sleep(pauseMs);
        }
    }

    private static void closeQuietly(BluetoothSocket s) {
        if (s == null) return;
        try {
            s.close();
        } catch (IOException ignored) {}
    }
}
