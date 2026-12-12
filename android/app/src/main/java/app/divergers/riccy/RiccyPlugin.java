package app.divergers.riccy;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONObject;

/**
 * Il codice nativo di Riccy.
 *
 * - Cartella condivisa (Storage Access Framework): funziona anche con Google Drive. I percorsi
 *   arrivano dal JavaScript come «devices/abc.json»: niente «..», niente percorsi assoluti. Drive può
 *   avere più file (o cartelle) con lo stesso nome: vedi {@link FolderNames}.
 * - Condivisione di una ricetta: file .ricetta nella cache, passato con FileProvider al foglio
 *   «Condividi» di Android (WhatsApp, email…), con il testo della ricetta come didascalia.
 * - Ricette in arrivo: MainActivity tiene da parte l'Intent con cui è stata aperta l'app
 *   (file .ricetta oppure un link condiviso dal browser) e il JavaScript lo chiede con takeIncoming.
 */
@CapacitorPlugin(name = "Riccy")
public class RiccyPlugin extends Plugin {
    private static final String PREFS = "riccy";
    private static final String TREE = "tree";
    private static final int MAX_INCOMING = 12 * 1024 * 1024;
    /*
     * Tetti per i file letti dalla cartella condivisa. Riccy legge solo nomi precisi (devices/*.json,
     * backup/riccy-AAAA-MM-GG.json, le foto nominate nelle ricette), ma uno di questi potrebbe essere
     * rovinato o gigante: senza tetto il telefono finirebbe la memoria e l'app si chiuderebbe a ogni
     * sincronizzazione. Un backup contiene anche le foto, per questo il tetto del testo è largo.
     */
    private static final int MAX_FOLDER_TEXT = 100 * 1024 * 1024;
    private static final int MAX_FOLDER_PHOTO = 20 * 1024 * 1024;

    /** L'Intent arrivato da fuori, in attesa che il JavaScript lo chieda. */
    static volatile Intent pending;


    /*
     * Google Drive per qualche secondo non elenca un file appena creato. Chi lo cercava di nuovo per nome
     * non lo trovava e ne creava un altro, che Drive chiamava «nome (1)». Qui si ricordano i file e le
     * cartelle creati da Riccy finché l'app resta aperta: la volta dopo si riscrive lo stesso file.
     * Chiave: cartella scelta + percorso. Valgono solo finché Drive non elenca un file con quel nome.
     */
    private final Map<String, Uri> createdFiles = new ConcurrentHashMap<>();
    private final Map<String, Uri> createdDirs = new ConcurrentHashMap<>();

    // ---- Cartella ----

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "onPicked");
    }

    @ActivityCallback
    private void onPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Nessuna cartella scelta");
            return;
        }
        Uri uri = result.getData().getData();
        int flags = result.getData().getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, flags);
        } catch (Exception error) {
            call.reject("Non posso usare questa cartella", error);
            return;
        }
        prefs().edit().putString(TREE, uri.toString()).apply();
        forgetCreated();
        JSObject ret = new JSObject();
        ret.put("label", labelOf(uri));
        call.resolve(ret);
    }

    @PluginMethod
    public void forgetFolder(PluginCall call) {
        Uri uri = treeUri();
        if (uri != null) {
            try {
                getContext().getContentResolver().releasePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                );
            } catch (Exception ignored) {
                // Già rilasciata.
            }
        }
        prefs().edit().remove(TREE).apply();
        forgetCreated();
        call.resolve();
    }

    @PluginMethod
    public void currentFolder(PluginCall call) {
        JSObject ret = new JSObject();
        Uri uri = treeUri();
        if (uri == null) ret.put("label", JSONObject.NULL);
        else ret.put("label", labelOf(uri));
        call.resolve(ret);
    }

    @PluginMethod
    public void readText(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Found file = find(call.getString("path", ""));
            if (file == null) {
                ret.put("text", JSONObject.NULL);
                call.resolve(ret);
                return;
            }
            if (file.size > MAX_FOLDER_TEXT) throw new IOException("File troppo grande");
            ret.put("text", new String(readAll(file.uri, MAX_FOLDER_TEXT), StandardCharsets.UTF_8));
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("Lettura non riuscita", error);
        }
    }

    @PluginMethod
    public void writeText(PluginCall call) {
        String text = call.getString("text", "");
        write(call, call.getString("path", ""), (text == null ? "" : text).getBytes(StandardCharsets.UTF_8));
    }

    @PluginMethod
    public void readBinary(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Found file = find(call.getString("path", ""));
            if (file == null) {
                ret.put("data", JSONObject.NULL);
                call.resolve(ret);
                return;
            }
            if (file.size > MAX_FOLDER_PHOTO) throw new IOException("File troppo grande");
            ret.put("data", Base64.encodeToString(readAll(file.uri, MAX_FOLDER_PHOTO), Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("Lettura non riuscita", error);
        }
    }

    @PluginMethod
    public void writeBinary(PluginCall call) {
        String data = call.getString("data", "");
        if (data == null || data.isEmpty()) {
            call.reject("Niente da scrivere");
            return;
        }
        try {
            write(call, call.getString("path", ""), Base64.decode(data, Base64.DEFAULT));
        } catch (IllegalArgumentException error) {
            call.reject("Dati non validi", error);
        }
    }

    /**
     * I file di una cartella. Quelli con lo stesso nome diventano «nome (1).json»… (vedi FolderNames), e
     * se Drive ha due cartelle con lo stesso nome si elencano i file di tutte e due. Se la cartella non
     * risponde è un errore: meglio saltare un giro che credere la cartella vuota.
     */
    @PluginMethod
    public void list(PluginCall call) {
        String dirPath = call.getString("dir", "");
        JSArray names = new JSArray();
        try {
            Uri tree = treeUri();
            if (tree != null && parts(dirPath) != null) {
                Set<String> seen = new HashSet<>();
                List<String> dirIds = dirs(tree, dirPath, false);
                if (!dirIds.isEmpty()) {
                    List<FolderNames.Item> items = childrenOf(tree, dirIds);
                    for (FolderNames.Item item : items) seen.add(item.name);
                    for (String name : FolderNames.files(items).keySet()) {
                        names.put(name);
                        seen.add(name);
                    }
                }
                // I file appena creati che Drive non elenca ancora: ci sono, solo non si vedono.
                String prefix = createdKey(dirPath == null || dirPath.isEmpty() ? "" : dirPath + "/");
                for (String key : createdFiles.keySet()) {
                    if (!key.startsWith(prefix)) continue;
                    String name = key.substring(prefix.length());
                    if (!name.isEmpty() && !name.contains("/") && seen.add(name)) names.put(name);
                }
            }
            JSObject ret = new JSObject();
            ret.put("names", names);
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("Cartella non raggiungibile", error);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String path = call.getString("path", "");
        try {
            Found file = find(path);
            if (file != null) DocumentsContract.deleteDocument(resolver(), file.uri);
        } catch (Exception ignored) {
            // Già tolto, o la cartella non risponde: ci si riprova al prossimo giro.
        }
        createdFiles.remove(createdKey(path));
        call.resolve();
    }

    // ---- Condivisione ----

    @PluginMethod
    public void shareRecipe(PluginCall call) {
        String fileName = safeName(call.getString("fileName", "Ricetta.ricetta"));
        String contents = call.getString("contents", "");
        String caption = call.getString("caption", "");
        String mime = call.getString("mime", "text/html");
        try {
            File dir = new File(getContext().getCacheDir(), "share");
            if (!dir.exists() && !dir.mkdirs()) throw new IOException("cache");
            // Le ricette mandate prima non servono più.
            File[] old = dir.listFiles();
            if (old != null) for (File item : old) item.delete();
            File file = new File(dir, fileName);
            try (OutputStream output = new FileOutputStream(file)) {
                output.write((contents == null ? "" : contents).getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime == null || mime.isEmpty() ? "text/html" : mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (caption != null && !caption.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, caption);
            send.setClipData(ClipData.newRawUri(fileName, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, null);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception error) {
            call.reject("Condivisione non riuscita", error);
        }
    }

    /** «Salva come» di sistema: la persona sceglie dove (anche Drive). */
    @PluginMethod
    public void saveFile(PluginCall call) {
        // Il contenuto va su file e si toglie dalla richiesta: Android mette da parte i dati della richiesta
        // mentre si sceglie dove salvare, e un backup con le foto (più di 1 MB) faceva chiudere l'app.
        String contents = call.getString("contents", "");
        if (contents.isEmpty()) {
            call.reject("Niente da salvare");
            return;
        }
        try (OutputStream output = new FileOutputStream(pendingSave())) {
            boolean binary = Boolean.TRUE.equals(call.getBoolean("base64", false));
            output.write(binary ? Base64.decode(contents, Base64.DEFAULT) : contents.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | IllegalArgumentException error) {
            call.reject("Salvataggio non riuscito", error);
            return;
        }
        call.getData().remove("contents");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mime", "application/json"));
        intent.putExtra(Intent.EXTRA_TITLE, safeName(call.getString("fileName", "riccy.json")));
        startActivityForResult(call, intent, "onSaveChosen");
    }

    /** Il file in attesa di sapere dove salvarlo. Resta anche se Android chiude l'app nel frattempo. */
    private File pendingSave() {
        return new File(getContext().getCacheDir(), "salva.tmp");
    }

    @ActivityCallback
    private void onSaveChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        File pending = pendingSave();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            pending.delete();
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }
        // Mai un file vuoto dato per salvato.
        if (pending.length() == 0) {
            call.reject("Salvataggio non riuscito");
            return;
        }
        try (InputStream input = new FileInputStream(pending);
             OutputStream output = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
            if (output == null) throw new IOException("stream");
            byte[] chunk = new byte[16384];
            int read;
            while ((read = input.read(chunk)) != -1) output.write(chunk, 0, read);
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("Salvataggio non riuscito", error);
        } finally {
            pending.delete();
        }
    }

    // ---- Barre di sistema ----

    /**
     * Il colore di sfondo della barra di stato e di quella di navigazione, uguale allo sfondo del tema
     * scelto in Riccy. Da Android 15 le barre sono trasparenti e si vede già lo sfondo dell'app; prima
     * avevano un colore loro (nero), che qui si sostituisce.
     */
    @PluginMethod
    public void setBarColor(PluginCall call) {
        String value = call.getString("color", "");
        final int color;
        try {
            color = android.graphics.Color.parseColor(value);
        } catch (Exception error) {
            call.reject("Colore non valido");
            return;
        }
        getActivity().runOnUiThread(() -> {
            android.view.Window window = getActivity().getWindow();
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
            call.resolve();
        });
    }

    // ---- In arrivo ----

    @PluginMethod
    public void takeIncoming(PluginCall call) {
        Intent intent = pending;
        pending = null;
        JSObject ret = new JSObject();
        ret.put("kind", JSONObject.NULL);
        ret.put("name", JSONObject.NULL);
        ret.put("text", JSONObject.NULL);
        if (intent == null) {
            call.resolve(ret);
            return;
        }
        try {
            String action = intent.getAction();
            Uri uri = null;
            if (Intent.ACTION_VIEW.equals(action)) {
                uri = intent.getData();
                // «Salva in Riccy» da una pagina: la ricetta è nel link, in base64 per link.
                if (uri != null && "riccy".equals(uri.getScheme())) {
                    String data = uri.getQueryParameter("d");
                    if (data != null && !data.isEmpty() && data.length() <= MAX_INCOMING) {
                        byte[] bytes = Base64.decode(data, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
                        ret.put("kind", "file");
                        ret.put("name", "riccy-link");
                        ret.put("text", new String(bytes, StandardCharsets.UTF_8));
                    }
                    call.resolve(ret);
                    return;
                }
            } else if (Intent.ACTION_SEND.equals(action)) {
                uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (uri == null) {
                    // Un testo condiviso: di solito il link di una pagina, dal browser.
                    CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                    if (text != null && text.length() > 0) {
                        ret.put("kind", "text");
                        ret.put("name", "");
                        ret.put("text", text.toString().substring(0, Math.min(text.length(), 4000)));
                    }
                    call.resolve(ret);
                    return;
                }
            }
            if (uri != null) {
                byte[] bytes = readAll(uri, MAX_INCOMING);
                ret.put("kind", "file");
                ret.put("name", displayName(uri));
                ret.put("text", new String(bytes, StandardCharsets.UTF_8));
            }
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("File non letto", error);
        }
    }

    // ---- Aiuti ----

    private android.content.SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private Uri treeUri() {
        String value = prefs().getString(TREE, null);
        return value == null || value.isEmpty() ? null : Uri.parse(value);
    }

    private String labelOf(Uri uri) {
        DocumentFile root = DocumentFile.fromTreeUri(getContext(), uri);
        if (root != null && root.getName() != null) return root.getName();
        return "Cartella";
    }

    private static boolean badPart(String part) {
        return part.isEmpty() || part.equals(".") || part.equals("..") || part.contains("\\");
    }

    private String createdKey(String path) {
        Uri tree = treeUri();
        return (tree == null ? "" : tree.toString()) + "|" + path;
    }

    private void forgetCreated() {
        createdFiles.clear();
        createdDirs.clear();
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private static Uri docUri(Uri tree, String id) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, id);
    }

    /** Le parti di un percorso, oppure null se una non va bene. «» = nessuna parte. */
    private static List<String> parts(String path) {
        List<String> out = new ArrayList<>();
        if (path == null || path.isEmpty()) return out;
        for (String part : path.split("/", -1)) {
            if (badPart(part)) return null;
            out.add(part);
        }
        return out;
    }

    /** Un file trovato: dove sta e quanto è grande (-1 se non si sa). */
    private static final class Found {
        final Uri uri;
        final long size;

        Found(Uri uri, long size) {
            this.uri = uri;
            this.size = size;
        }
    }

    /** Il contenuto di una cartella, con una sola domanda al fornitore (su Drive ogni domanda costa). */
    private List<FolderNames.Item> children(Uri tree, String parentId) throws IOException {
        Uri uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE };
        List<FolderNames.Item> out = new ArrayList<>();
        try (Cursor cursor = resolver().query(uri, columns, null, null, null)) {
            if (cursor == null) throw new IOException("Cartella non raggiungibile");
            while (cursor.moveToNext()) {
                String id = cursor.getString(0);
                String name = cursor.getString(1);
                boolean dir = Document.MIME_TYPE_DIR.equals(cursor.getString(2));
                long size = cursor.isNull(3) ? -1 : cursor.getLong(3);
                if (id != null && name != null) out.add(new FolderNames.Item(id, name, dir, size));
            }
        } catch (RuntimeException error) {
            throw new IOException(error);
        }
        return out;
    }

    private List<FolderNames.Item> childrenOf(Uri tree, List<String> dirIds) throws IOException {
        List<FolderNames.Item> all = new ArrayList<>();
        for (String id : dirIds) all.addAll(children(tree, id));
        return all;
    }

    /**
     * Le cartelle a quel percorso («» = la cartella scelta). Più d'una se Drive ne ha due con lo stesso
     * nome: si leggono tutte, e si crea nella prima. Con create si creano quelle che mancano; senza,
     * vuoto se il percorso non c'è.
     */
    private List<String> dirs(Uri tree, String path, boolean create) throws IOException {
        List<String> parts = parts(path);
        if (parts == null) throw new IOException("Percorso non valido");
        List<String> current = new ArrayList<>(Collections.singletonList(DocumentsContract.getTreeDocumentId(tree)));
        String sub = "";
        for (String part : parts) {
            sub = sub.isEmpty() ? part : sub + "/" + part;
            List<String> next = new ArrayList<>();
            for (FolderNames.Item item : FolderNames.dirs(childrenOf(tree, current), part)) next.add(item.id);
            if (next.isEmpty()) {
                Uri remembered = createdDirs.get(createdKey(sub));
                if (remembered != null) next.add(DocumentsContract.getDocumentId(remembered));
            }
            if (next.isEmpty() && create) {
                Uri made = DocumentsContract.createDocument(resolver(), docUri(tree, current.get(0)), Document.MIME_TYPE_DIR, part);
                if (made == null) throw new IOException("Non posso creare la cartella");
                createdDirs.put(createdKey(sub), made);
                next.add(DocumentsContract.getDocumentId(made));
            }
            if (next.isEmpty()) return next;
            current = next;
        }
        return current;
    }

    /** Il file a quel percorso, oppure null. Vale anche per quelli appena creati che Drive non elenca ancora. */
    private Found find(String path) throws IOException {
        Uri tree = treeUri();
        List<String> parts = parts(path);
        if (tree == null || parts == null || parts.isEmpty()) return null;
        String name = parts.get(parts.size() - 1);
        int slash = path.lastIndexOf('/');
        List<String> dirIds = dirs(tree, slash < 0 ? "" : path.substring(0, slash), false);
        if (!dirIds.isEmpty()) {
            List<FolderNames.Item> items = childrenOf(tree, dirIds);
            FolderNames.Item item = FolderNames.files(items).get(name);
            if (item != null) return new Found(docUri(tree, item.id), item.size);
            if (FolderNames.hasDir(items, name)) return null;
        }
        Uri remembered = createdFiles.get(createdKey(path));
        return remembered == null ? null : new Found(remembered, -1);
    }

    private void write(PluginCall call, String path, byte[] bytes) {
        Uri tree = treeUri();
        List<String> parts = parts(path);
        if (parts == null || parts.isEmpty()) {
            call.reject("Percorso non valido");
            return;
        }
        if (tree == null) {
            call.reject("Non posso scrivere in questa cartella");
            return;
        }
        String name = parts.get(parts.size() - 1);
        int slash = path.lastIndexOf('/');
        try {
            List<String> dirIds = dirs(tree, slash < 0 ? "" : path.substring(0, slash), true);
            List<FolderNames.Item> items = childrenOf(tree, dirIds);
            String key = createdKey(path);
            // Con più file con lo stesso nome si scrive nel primo: gli altri sono «nome (1)»… e il
            // JavaScript, dopo averli letti, li toglie.
            FolderNames.Item item = FolderNames.files(items).get(name);
            Uri target = item == null ? null : docUri(tree, item.id);
            if (target == null && FolderNames.hasDir(items, name)) {
                call.reject("Esiste una cartella con questo nome");
                return;
            }
            // Creato poco fa e non ancora elencato da Drive: si riscrive quello, non se ne crea un altro.
            boolean remembered = false;
            if (target == null) {
                target = createdFiles.get(key);
                remembered = target != null;
            }
            if (target == null) target = createIn(tree, dirIds.get(0), name, key);
            try {
                writeStream(target, bytes);
            } catch (IOException error) {
                if (!remembered) throw error;
                // Il file ricordato è stato tolto da fuori (per esempio dal sito di Drive): si crea di nuovo.
                createdFiles.remove(key);
                target = createIn(tree, dirIds.get(0), name, key);
                writeStream(target, bytes);
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Scrittura non riuscita", error);
        }
    }

    private Uri createIn(Uri tree, String parentId, String name, String key) throws IOException {
        // Con octet-stream il fornitore non aggiunge estensioni al nome.
        Uri file = DocumentsContract.createDocument(resolver(), docUri(tree, parentId), "application/octet-stream", name);
        if (file == null) throw new IOException("Non posso scrivere in questa cartella");
        createdFiles.put(key, file);
        return file;
    }

    /** Si sostituisce il contenuto del file esistente: su Drive cancellare e ricreare può fallire. */
    private void writeStream(Uri uri, byte[] bytes) throws IOException {
        IOException last = null;
        for (String mode : new String[] { "wt", "rwt", "w" }) {
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, mode)) {
                if (output == null) continue;
                output.write(bytes);
                output.flush();
                return;
            } catch (IOException | IllegalArgumentException | SecurityException error) {
                last = error instanceof IOException ? (IOException) error : new IOException(error);
            }
        }
        throw last != null ? last : new IOException("Scrittura non riuscita");
    }

    private byte[] readAll(Uri uri, int max) throws IOException {
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            if (input == null) throw new IOException("stream");
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            int read;
            while ((read = input.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
                if (buffer.size() > max) throw new IOException("File troppo grande");
            }
            return buffer.toByteArray();
        }
    }

    private String displayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null) return name;
            }
        } catch (Exception ignored) {
            // Il nome è solo informativo.
        }
        String last = uri.getLastPathSegment();
        return last == null ? "" : last;
    }

    private static String safeName(String name) {
        String clean = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
        return clean.isEmpty() ? "Ricetta.ricetta" : clean;
    }
}
