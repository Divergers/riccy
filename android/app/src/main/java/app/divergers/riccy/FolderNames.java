package app.divergers.riccy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * I nomi dei file come li vede il JavaScript.
 *
 * Google Drive permette due file con lo stesso nome nella stessa cartella (succede quando due
 * dispositivi, o due scritture ravvicinate, creano lo stesso file prima che Drive li allinei). Sul
 * computer Drive li mostra come «nome.json» e «nome (1).json»; sul telefono, attraverso Android, hanno
 * proprio lo stesso nome. Qui si fa come sul computer: il primo (in ordine di identificativo, che non
 * cambia) tiene il nome, gli altri diventano «nome (1).json», «nome (2).json»… Così il JavaScript li
 * vede tutti, li legge tutti e toglie i doppioni come fa con quelli del computer.
 *
 * Anche le cartelle possono essere doppie: chi chiama unisce il contenuto di tutte quelle con lo
 * stesso nome prima di chiamare {@link #files}.
 *
 * Niente Android qui dentro: si prova con i test sul computer.
 */
final class FolderNames {
    private FolderNames() {}

    /** Un file o una cartella: identificativo del documento, nome, tipo, grandezza (-1 se non si sa). */
    static final class Item {
        final String id;
        final String name;
        final boolean dir;
        final long size;

        Item(String id, String name, boolean dir, long size) {
            this.id = id;
            this.name = name;
            this.dir = dir;
            this.size = size;
        }
    }

    /** I file (non le cartelle), con il nome che vede il JavaScript. Ordinati per nome. */
    static Map<String, Item> files(List<Item> items) {
        Set<String> taken = new HashSet<>();
        Set<String> ids = new HashSet<>();
        Map<String, List<Item>> groups = new TreeMap<>();
        for (Item item : items) {
            if (item.name == null || item.id == null || !ids.add(item.id)) continue;
            taken.add(item.name);
            if (item.dir) continue;
            List<Item> group = groups.get(item.name);
            if (group == null) {
                group = new ArrayList<>();
                groups.put(item.name, group);
            }
            group.add(item);
        }
        Map<String, Item> out = new TreeMap<>();
        for (Map.Entry<String, List<Item>> entry : groups.entrySet()) {
            List<Item> group = entry.getValue();
            Collections.sort(group, (a, b) -> a.id.compareTo(b.id));
            out.put(entry.getKey(), group.get(0));
            int number = 1;
            for (int i = 1; i < group.size(); i++) {
                String name = variant(entry.getKey(), number);
                while (taken.contains(name)) name = variant(entry.getKey(), ++number);
                taken.add(name);
                out.put(name, group.get(i));
                number++;
            }
        }
        return out;
    }

    /** Le cartelle con quel nome, in ordine di identificativo: la prima è quella in cui si crea. */
    static List<Item> dirs(List<Item> items, String name) {
        List<Item> out = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        for (Item item : items) {
            if (item.dir && name.equals(item.name) && item.id != null && ids.add(item.id)) out.add(item);
        }
        Collections.sort(out, (a, b) -> a.id.compareTo(b.id));
        return out;
    }

    /** True se nell'elenco c'è una cartella con quel nome. */
    static boolean hasDir(List<Item> items, String name) {
        for (Item item : items) if (item.dir && name.equals(item.name)) return true;
        return false;
    }

    /** «foto.jpg», 2 → «foto (2).jpg»; senza estensione «nome (2)». Come Drive sul computer. */
    static String variant(String name, int number) {
        int dot = name.lastIndexOf('.');
        if (dot <= 0) return name + " (" + number + ")";
        return name.substring(0, dot) + " (" + number + ")" + name.substring(dot);
    }
}
