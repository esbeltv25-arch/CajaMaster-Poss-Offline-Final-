package com.cajamaster.pos;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.webkit.MimeTypeMap;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;

@CapacitorPlugin(
    name = "CajaNative",
    permissions = {
        @Permission(
            alias = "camera",
            strings = { Manifest.permission.CAMERA }
        ),
        @Permission(
            alias = "bluetooth",
            strings = { Manifest.permission.BLUETOOTH_CONNECT }
        )
    }
)
public class CajaNativePlugin extends Plugin {

    private static final String TAG = "CajaNativePlugin";
    private static SyncRelayServer syncServerInstance = null;
    private static int syncServerPort = 8787;

    /** One print job at a time, off the plugin thread. */
    private final ExecutorService printExecutor = Executors.newSingleThreadExecutor();
    /** Keeps the off-screen WebView alive while Android's print dialog uses it. */
    private WebView printWebView = null;

    // ==========================================================
    // THERMAL PRINTERS: classic Bluetooth (SPP), TCP 9100, system print
    // ==========================================================

    private boolean needsBluetoothPermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                        != PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void btListPaired(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "btListPermissionCallback");
            return;
        }
        doBtListPaired(call);
    }

    @PermissionCallback
    private void btListPermissionCallback(PluginCall call) {
        if (needsBluetoothPermission()) {
            call.reject("Permiso de Bluetooth denegado", "PERMISSION_DENIED");
            return;
        }
        doBtListPaired(call);
    }

    @android.annotation.SuppressLint("MissingPermission") // checked in btListPaired()
    private void doBtListPaired(PluginCall call) {
        BluetoothAdapter adapter = PrinterTransport.getAdapter(getContext());
        if (adapter == null) {
            call.reject("Este teléfono no tiene Bluetooth", "NO_BLUETOOTH");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("El Bluetooth está apagado", "BLUETOOTH_OFF");
            return;
        }
        JSArray list = new JSArray();
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    JSObject o = new JSObject();
                    String name = d.getName();
                    o.put("name", name != null && !name.isEmpty() ? name : d.getAddress());
                    o.put("address", d.getAddress());
                    BluetoothClass cls = d.getBluetoothClass();
                    o.put("majorClass", cls != null ? cls.getMajorDeviceClass() : -1);
                    o.put("type", d.getType());
                    list.put(o);
                }
            }
        } catch (SecurityException e) {
            call.reject("Permiso de Bluetooth denegado", "PERMISSION_DENIED");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("devices", list);
        call.resolve(ret);
    }

    @PluginMethod
    public void btSend(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "btSendPermissionCallback");
            return;
        }
        doBtSend(call);
    }

    @PermissionCallback
    private void btSendPermissionCallback(PluginCall call) {
        if (needsBluetoothPermission()) {
            call.reject("Permiso de Bluetooth denegado", "PERMISSION_DENIED");
            return;
        }
        doBtSend(call);
    }

    private void doBtSend(final PluginCall call) {
        final String address = call.getString("address");
        final byte[] data = decodeBase64Arg(call);
        if (address == null || address.isEmpty() || data == null) return;
        final Context ctx = getContext();
        printExecutor.execute(() -> {
            try {
                PrinterTransport.sendBluetooth(ctx, address.toUpperCase(), data);
                JSObject ret = new JSObject();
                ret.put("sent", data.length);
                call.resolve(ret);
            } catch (SecurityException e) {
                call.reject("Permiso de Bluetooth denegado", "PERMISSION_DENIED");
            } catch (Exception e) {
                Log.e(TAG, "Bluetooth print failed", e);
                call.reject(e.getMessage() != null ? e.getMessage() : "Fallo de Bluetooth", "BT_SEND_FAILED");
            }
        });
    }

    @PluginMethod
    public void tcpSend(final PluginCall call) {
        final String host = call.getString("host");
        final int port = call.getInt("port", 9100);
        final int timeout = call.getInt("timeout", 6000);
        if (host == null || host.trim().isEmpty()) {
            call.reject("Falta la dirección IP de la impresora");
            return;
        }
        final byte[] data = decodeBase64Arg(call);
        if (data == null) return;
        printExecutor.execute(() -> {
            try {
                PrinterTransport.sendTcp(host.trim(), port, data, timeout);
                JSObject ret = new JSObject();
                ret.put("sent", data.length);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "TCP print failed", e);
                call.reject(e.getMessage() != null ? e.getMessage() : "Fallo de red", "TCP_SEND_FAILED");
            }
        });
    }

    /** Decodes the "data" base64 argument; rejects the call and returns null when invalid. */
    private byte[] decodeBase64Arg(PluginCall call) {
        String b64 = call.getString("data");
        if (b64 == null || b64.isEmpty()) {
            call.reject("No hay datos para imprimir");
            return null;
        }
        try {
            return Base64.decode(b64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Datos de impresión no válidos");
            return null;
        }
    }

    /**
     * Opens Android's print screen for an HTML document (any installed print
     * service, or «Save as PDF»). The WebView of the app cannot run window.print().
     */
    @PluginMethod
    public void printHtml(final PluginCall call) {
        final String html = call.getString("html");
        final String jobName = call.getString("name", "CajaMaster");
        if (html == null || html.isEmpty()) {
            call.reject("No hay contenido para imprimir");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                final WebView webView = new WebView(getActivity());
                final boolean[] started = { false };
                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (started[0]) return;
                        started[0] = true;
                        try {
                            PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                            pm.print(jobName, adapter, new PrintAttributes.Builder().build());
                            JSObject ret = new JSObject();
                            ret.put("started", true);
                            call.resolve(ret);
                        } catch (Exception e) {
                            Log.e(TAG, "printHtml failed", e);
                            call.reject("No se pudo abrir la impresión de Android: " + e.getMessage());
                        }
                    }
                });
                printWebView = webView;
                webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                Log.e(TAG, "printHtml setup failed", e);
                call.reject("No se pudo preparar la impresión: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void checkCameraPermission(PluginCall call) {
        boolean granted = ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED;

        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }

        requestPermissionForAlias("camera", call, "cameraPermissionCallback");
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        boolean granted = ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED;

        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    /**
     * Stable per-device identifier for licensing (Settings.Secure.ANDROID_ID).
     * It is unique per device + app signing key and survives clearing data and
     * reinstalling the app (it only changes on a factory reset).
     */
    @PluginMethod
    public void getHardwareId(PluginCall call) {
        String id = null;
        try {
            id = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
        } catch (Exception e) {
            Log.w(TAG, "ANDROID_ID not available", e);
        }
        if (id == null || id.isEmpty()) {
            call.reject("ANDROID_ID not available");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("id", id);
        call.resolve(ret);
    }

    @PluginMethod
    public void getLocalIpAddress(PluginCall call) {
        String ip = findLocalIpAddress();
        JSObject ret = new JSObject();
        ret.put("ip", ip != null ? ip : "127.0.0.1");
        call.resolve(ret);
    }

    @PluginMethod
    public void startSyncServer(PluginCall call) {
        final int port = call.getInt("port", 8787);
        // Run off the plugin thread: binding the socket may take a moment.
        new Thread(() -> {
            synchronized (CajaNativePlugin.class) {
                try {
                    // IMPORTANT: if the relay is already listening on this port, keep it.
                    // Restarting it would drop every connected terminal on each reconnect.
                    if (syncServerInstance != null && syncServerInstance.isStarted() && syncServerPort == port) {
                        resolveServerInfo(call, port, true);
                        return;
                    }

                    if (syncServerInstance != null) {
                        try {
                            syncServerInstance.stop(1000);
                        } catch (Exception ignored) {}
                        syncServerInstance = null;
                    }

                    SyncRelayServer server = new SyncRelayServer(port);
                    server.start();
                    boolean ok = server.awaitStart(4000);
                    if (!ok) {
                        Exception err = server.getStartError();
                        try { server.stop(500); } catch (Exception ignored) {}
                        Log.e(TAG, "Sync server failed to bind on port " + port, err);
                        call.reject("No se pudo abrir el puerto " + port + (err != null ? (": " + err.getMessage()) : ""));
                        return;
                    }

                    syncServerInstance = server;
                    syncServerPort = port;
                    Log.i(TAG, "Sync server started on " + findLocalIpAddress() + ":" + port);
                    resolveServerInfo(call, port, false);
                } catch (Exception e) {
                    Log.e(TAG, "Error starting sync server", e);
                    call.reject("Failed to start sync server: " + e.getMessage(), e);
                }
            }
        }).start();
    }

    private void resolveServerInfo(PluginCall call, int port, boolean alreadyRunning) {
        String ip = findLocalIpAddress();
        JSObject ret = new JSObject();
        ret.put("running", true);
        ret.put("alreadyRunning", alreadyRunning);
        ret.put("port", port);
        ret.put("clientCount", syncServerInstance != null ? syncServerInstance.getClientCount() : 0);
        ret.put("ip", ip != null ? ip : "127.0.0.1");
        call.resolve(ret);
    }

    @PluginMethod
    public void stopSyncServer(PluginCall call) {
        try {
            if (syncServerInstance != null) {
                syncServerInstance.stop();
                syncServerInstance = null;
            }
            JSObject ret = new JSObject();
            ret.put("running", false);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Error stopping sync server", e);
            call.reject("Failed to stop sync server: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getSyncServerStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean running = syncServerInstance != null && syncServerInstance.isStarted();
        ret.put("running", running);
        ret.put("port", syncServerPort);
        ret.put("clientCount", syncServerInstance != null ? syncServerInstance.getClientCount() : 0);
        ret.put("ip", findLocalIpAddress());
        call.resolve(ret);
    }

    @PluginMethod
    public void share(PluginCall call) {
        String title = call.getString("title", "CajaMaster POS");
        String text = call.getString("text");
        String url = call.getString("url");
        String base64File = call.getString("base64File");
        String filename = call.getString("filename", "document.pdf");
        String mimeType = call.getString("mimeType", "application/pdf");
        String dialogTitle = call.getString("dialogTitle", "Compartir con CajaMaster");

        try {
            Intent intent = new Intent(Intent.ACTION_SEND);

            if (base64File != null && !base64File.isEmpty()) {
                // Decode file and write to application cache
                byte[] bytes = Base64.decode(base64File, Base64.DEFAULT);
                File cacheDir = new File(getContext().getCacheDir(), "shared_files");
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }

                File tempFile = new File(cacheDir, filename);
                FileOutputStream fos = new FileOutputStream(tempFile);
                fos.write(bytes);
                fos.flush();
                fos.close();

                Uri contentUri = FileProvider.getUriForFile(
                        getActivity(),
                        getContext().getPackageName() + ".fileprovider",
                        tempFile
                );

                intent.setType(mimeType != null ? mimeType : "*/*");
                intent.putExtra(Intent.EXTRA_STREAM, contentUri);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    intent.setClipData(ClipData.newRawUri(title, contentUri));
                }
            } else {
                intent.setType("text/plain");
            }

            if (text != null && !text.isEmpty()) {
                String fullText = text;
                if (url != null && !url.isEmpty()) {
                    fullText = fullText + "\n" + url;
                }
                intent.putExtra(Intent.EXTRA_TEXT, fullText);
            } else if (url != null && !url.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, url);
            }

            if (title != null && !title.isEmpty()) {
                intent.putExtra(Intent.EXTRA_SUBJECT, title);
            }

            Intent chooser = Intent.createChooser(intent, dialogTitle);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            getActivity().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("methodUsed", "nativeIntent");
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Native share error", e);
            call.reject("Error launching native share dialog: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String urlString = call.getString("url");
        if (urlString == null || urlString.trim().isEmpty()) {
            call.reject("URL string cannot be empty");
            return;
        }

        try {
            Uri uri = Uri.parse(urlString.trim());
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            getActivity().startActivity(intent);

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Error opening external URL: " + urlString, e);
            call.reject("Could not open external URL: " + e.getMessage(), e);
        }
    }

    /**
     * Sends plain text straight to the first installed app of the list (e.g. Telegram and its
     * variants), opening its own chat picker. Does not depend on t.me links, which Android may
     * open in the browser instead of the app.
     */
    @PluginMethod
    public void shareTextToApp(PluginCall call) {
        String text = call.getString("text", "");
        JSArray packages = call.getArray("packages", new JSArray());
        try {
            List<String> list = packages.toList();
            for (String pkg : list) {
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("text/plain");
                intent.putExtra(Intent.EXTRA_TEXT, text);
                intent.setPackage(pkg);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getActivity().startActivity(intent);
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    ret.put("packageName", pkg);
                    call.resolve(ret);
                    return;
                } catch (ActivityNotFoundException notInstalled) {
                    // try the next app of the list
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Error sharing text to app", e);
            call.reject("Could not share text: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void clearAppCache(PluginCall call) {
        try {
            getActivity().runOnUiThread(() -> {
                try {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().clearCache(true);
                    }
                    deleteDir(getContext().getCacheDir());
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("Error clearing cache: " + e.getMessage(), e);
                }
            });
        } catch (Exception e) {
            call.reject("Error dispatching cache clear: " + e.getMessage(), e);
        }
    }

    private boolean deleteDir(File dir) {
        if (dir != null && dir.isDirectory()) {
            String[] children = dir.list();
            if (children != null) {
                for (String child : children) {
                    boolean success = deleteDir(new File(dir, child));
                    if (!success) return false;
                }
            }
            return dir.delete();
        } else if (dir != null && dir.isFile()) {
            return dir.delete();
        }
        return false;
    }

    private String findLocalIpAddress() {
        try {
            List<NetworkInterface> interfaces = Collections.list(NetworkInterface.getNetworkInterfaces());
            String wifiAny = null;
            String lanAny = null;
            String anyIp = null;
            for (NetworkInterface intf : interfaces) {
                try {
                    if (!intf.isUp() || intf.isLoopback()) continue;
                } catch (Exception ignored) {}
                String name = intf.getName().toLowerCase();
                // wlan0 (Wi-Fi), swlan0/ap0/softap0 (hotspot), eth0 (cable)
                boolean isWifi = name.startsWith("wlan") || name.startsWith("swlan")
                        || name.startsWith("ap") || name.startsWith("softap") || name.startsWith("eth");
                for (InetAddress addr : Collections.list(intf.getInetAddresses())) {
                    if (addr.isLoopbackAddress() || !(addr instanceof Inet4Address)) continue;
                    String ip = addr.getHostAddress();
                    if (isWifi && addr.isSiteLocalAddress()) {
                        return ip; // best candidate: private IP on Wi-Fi / hotspot
                    }
                    if (isWifi && wifiAny == null) wifiAny = ip;
                    if (addr.isSiteLocalAddress() && lanAny == null) lanAny = ip;
                    if (anyIp == null) anyIp = ip;
                }
            }
            if (wifiAny != null) return wifiAny;
            if (lanAny != null) return lanAny;
            if (anyIp != null) return anyIp;
        } catch (Exception e) {
            Log.e(TAG, "Error finding local IP", e);
        }
        return "127.0.0.1";
    }
}
