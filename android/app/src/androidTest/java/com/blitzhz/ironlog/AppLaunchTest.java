package com.blitzhz.ironlog;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class AppLaunchTest {
    @Test
    public void installedJournalKeepsItsPackageAndLauncher() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        // A different package would isolate upgrades from the existing journal.
        assertEquals("com.blitzhz.ironlog", app.getPackageName());
        PackageManager manager = app.getPackageManager();
        Intent launch = manager.getLaunchIntentForPackage(app.getPackageName());
        assertNotNull(launch);
        assertTrue(launch.hasCategory(Intent.CATEGORY_LAUNCHER));
        assertEquals(new ComponentName(app, MainActivity.class), launch.getComponent());
        ActivityInfo activity = manager.getActivityInfo(launch.getComponent(), 0);
        assertTrue(activity.exported);
        assertEquals(ActivityInfo.LAUNCH_SINGLE_TASK, activity.launchMode);
    }
}
