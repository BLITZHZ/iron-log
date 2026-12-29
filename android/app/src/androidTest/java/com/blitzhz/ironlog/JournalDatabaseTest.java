package com.blitzhz.ironlog;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import java.util.UUID;

public class JournalDatabaseTest {
    @Test public void migrationsAndDurableUpdates() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String name = "and06-test-" + UUID.randomUUID() + ".db";
        String raw = "{\"iron-program\":\"{\",\"iron-history\":\"[]\",\"iron-current\":null,"
            + "\"iron-transaction\":null,\"iron-before-import\":null,\"iron-damaged\":null}";
        try {
            try (JournalDatabase db = new JournalDatabase(context, name)) {
                assertNull(db.load("foreign"));
                assertFalse(db.migrate("foreign", raw));
                assertEquals("new", db.load(db.token));
                assertFalse(db.migrate(db.token, raw.replace("\"iron-damaged\"", "\"unknown\"")));
                assertEquals("new", db.load(db.token));
                assertTrue(db.migrate(db.token, raw));
                assertFalse(db.migrate(db.token, raw));
                assertFalse(db.put("foreign", 1, "iron-current", "null"));
                assertFalse(db.put(db.token, 1, "other", "null"));
                assertTrue(db.put(db.token, 1, "iron-current", "\"Жим 41.25 × 13\""));
                assertFalse(db.put(db.token, 1, "iron-current", "null"));
            }
            try (JournalDatabase db = new JournalDatabase(context, name)) {
                JSONObject result = new JSONObject(db.load(db.token));
                assertEquals(2, result.getLong("revision"));
                assertEquals("{", result.getJSONObject("values").getString("iron-program"));
                assertEquals("Жим 41.25 × 13", result.getJSONObject("values").getString("iron-current"));
                String large = new String(new char[3 * 1024 * 1024]).replace('\0', 'x');
                assertTrue(db.put(db.token, 2, "iron-history", JSONObject.quote(large)));
                assertEquals(large, new JSONObject(db.load(db.token)).getJSONObject("values").getString("iron-history"));
            }
        } finally {
            context.deleteDatabase(name);
        }
    }
}
