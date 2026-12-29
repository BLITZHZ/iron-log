package com.blitzhz.ironlog;

import static org.junit.Assert.assertEquals;

import android.webkit.JavascriptInterface;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.junit.Test;

public class JournalBridgeTest {
    @Test
    public void webViewExposesOnlyTheThreeTokenBasedOperations() throws Exception {
        Set<Method> exposed = new HashSet<>();
        for (Method method : JournalDatabase.class.getMethods()) {
            if (method.isAnnotationPresent(JavascriptInterface.class)) exposed.add(method);
        }

        Method load = JournalDatabase.class.getMethod("load", String.class);
        Method migrate = JournalDatabase.class.getMethod("migrate", String.class, String.class);
        Method put = JournalDatabase.class.getMethod("put", String.class, long.class, String.class, String.class);
        assertEquals(new HashSet<>(Arrays.asList(load, migrate, put)), exposed);
        assertEquals(String.class, load.getReturnType());
        assertEquals(boolean.class, migrate.getReturnType());
        assertEquals(boolean.class, put.getReturnType());
    }
}
