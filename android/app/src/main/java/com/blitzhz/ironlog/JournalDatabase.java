package com.blitzhz.ironlog;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteDatabaseCorruptException;
import android.database.sqlite.SQLiteOpenHelper;
import android.database.sqlite.SQLiteStatement;
import android.webkit.JavascriptInterface;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

// Called on WebView's Java bridge thread. SQLite owns the durable state;
// the JS mirror only advances after endTransaction has returned.
public final class JournalDatabase extends SQLiteOpenHelper {
    private static final List<String> KEYS = Arrays.asList(
        "iron-program", "iron-history", "iron-current",
        "iron-transaction", "iron-before-import", "iron-damaged"
    );
    final String token = UUID.randomUUID().toString();

    JournalDatabase(Context context, String name) {
        super(context.getApplicationContext(), name, null, 1, db -> {
            // Android's default corruption handler can delete the database.
            throw new SQLiteDatabaseCorruptException("Cannot open IRON LOG database");
        });
        setWriteAheadLoggingEnabled(false);
    }

    @Override public void onConfigure(SQLiteDatabase db) {
        db.execSQL("PRAGMA synchronous=FULL");
        if (number(db, "PRAGMA synchronous") != 2) throw new IllegalStateException();
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE journal (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
        db.execSQL("CREATE TABLE state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL)");
        db.execSQL("INSERT INTO state VALUES(1,0)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        throw new IllegalStateException("Unsupported journal version");
    }

    private static long number(SQLiteDatabase db, String sql) {
        try (SQLiteStatement stmt = db.compileStatement(sql)) {
            return stmt.simpleQueryForLong();
        }
    }

    private static long revision(SQLiteDatabase db) {
        return number(db, "SELECT revision FROM state WHERE id=1");
    }

    // One encoded JSON string (or null) per row. Scalar queries avoid the
    // CursorWindow row-size limit for large histories and recovery snapshots.
    private static String read(SQLiteDatabase db, String key) {
        try (SQLiteStatement stmt = db.compileStatement("SELECT value FROM journal WHERE name=?")) {
            stmt.bindString(1, key);
            return stmt.simpleQueryForString();
        }
    }

    private static void write(SQLiteDatabase db, String key, String encoded, boolean insert) {
        db.execSQL(insert ? "INSERT INTO journal(value,name) VALUES(?,?)"
                          : "UPDATE journal SET value=? WHERE name=?", new Object[]{encoded, key});
        if (!encoded.equals(read(db, key))) throw new IllegalStateException();
    }

    @JavascriptInterface
    public String load(String secret) {
        if (!token.equals(secret)) return null;
        try {
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                long rev = revision(db);
                long count = number(db, "SELECT count(*) FROM journal");
                if (rev == 0 && count == 0) return "new";
                if (rev < 1 || count != KEYS.size()) return null;
                StringBuilder result = new StringBuilder("{\"revision\":").append(rev).append(",\"values\":{");
                for (String key : KEYS) {
                    result.append(JSONObject.quote(key)).append(':').append(read(db, key)).append(',');
                }
                result.setLength(result.length() - 1);
                return result.append("}}").toString();
            } finally {
                db.endTransaction();
            }
        } catch (RuntimeException error) {
            return null;
        }
    }

    @JavascriptInterface
    public boolean migrate(String secret, String raw) {
        if (!token.equals(secret)) return false;
        try {
            JSONObject source = new JSONObject(raw);
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                if (revision(db) != 0 || source.length() != KEYS.size()) return false;
                for (String key : KEYS) {
                    Object value = source.get(key);
                    if (value != JSONObject.NULL && !(value instanceof String)) return false;
                    write(db, key, value == JSONObject.NULL ? "null" : JSONObject.quote((String) value), true);
                }
                db.execSQL("UPDATE state SET revision=1 WHERE id=1");
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
            return true;
        } catch (RuntimeException | JSONException error) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean put(String secret, long expected, String key, String encoded) {
        if (!token.equals(secret) || !KEYS.contains(key) || expected < 1) return false;
        try {
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                if (revision(db) != expected) return false;
                write(db, key, encoded, false);
                db.execSQL("UPDATE state SET revision=revision+1 WHERE id=1");
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
            return true;
        } catch (RuntimeException error) {
            return false;
        }
    }
}
