package app.divergers.riccy;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class FolderNamesTest {

    private static FolderNames.Item file(String id, String name) {
        return new FolderNames.Item(id, name, false, 10);
    }

    private static FolderNames.Item dir(String id, String name) {
        return new FolderNames.Item(id, name, true, -1);
    }

    @Test
    public void unFileSoloTieneIlSuoNome() {
        Map<String, FolderNames.Item> files = FolderNames.files(Arrays.asList(file("1", "a.json"), file("2", "b.json")));
        assertEquals(Arrays.asList("a.json", "b.json"), new ArrayList<>(files.keySet()));
    }

    @Test
    public void iDoppioniPrendonoIlNumeroInOrdineDiIdentificativo() {
        List<FolderNames.Item> items = Arrays.asList(file("c", "a.json"), file("a", "a.json"), file("b", "a.json"));
        Map<String, FolderNames.Item> files = FolderNames.files(items);
        assertEquals("a", files.get("a.json").id);
        assertEquals("b", files.get("a (1).json").id);
        assertEquals("c", files.get("a (2).json").id);
        // L'ordine dell'elenco non conta: stesso risultato.
        Map<String, FolderNames.Item> again = FolderNames.files(Arrays.asList(items.get(2), items.get(0), items.get(1)));
        assertEquals("c", again.get("a (2).json").id);
    }

    @Test
    public void unNomeGiàPresoSiSalta() {
        Map<String, FolderNames.Item> files = FolderNames.files(Arrays.asList(file("1", "a.jpg"), file("2", "a (1).jpg"), file("3", "a.jpg")));
        assertEquals("2", files.get("a (1).jpg").id);
        assertEquals("3", files.get("a (2).jpg").id);
        assertEquals(3, files.size());
    }

    @Test
    public void loStessoFileInDueCartelleSiContaUnaVolta() {
        Map<String, FolderNames.Item> files = FolderNames.files(Arrays.asList(file("1", "a.jpg"), file("1", "a.jpg")));
        assertEquals(1, files.size());
    }

    @Test
    public void leCartelleNonSonoFile() {
        List<FolderNames.Item> items = Arrays.asList(dir("9", "photos"), dir("3", "photos"), file("1", "photos.json"));
        assertEquals(Arrays.asList("photos.json"), new ArrayList<>(FolderNames.files(items).keySet()));
        List<FolderNames.Item> dirs = FolderNames.dirs(items, "photos");
        assertEquals(2, dirs.size());
        assertEquals("3", dirs.get(0).id);
        assertTrue(FolderNames.hasDir(items, "photos"));
        assertFalse(FolderNames.hasDir(items, "photos.json"));
    }

    @Test
    public void nomiDeiDoppioniComeDriveSulComputer() {
        assertEquals("foto (2).jpg", FolderNames.variant("foto.jpg", 2));
        assertEquals("abc.json (1).tmp", FolderNames.variant("abc.json.tmp", 1));
        assertEquals("senza (1)", FolderNames.variant("senza", 1));
        assertEquals(".nascosto (1)", FolderNames.variant(".nascosto", 1));
    }
}
