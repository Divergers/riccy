package app.divergers.riccy;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RiccyPlugin.class);
        super.onCreate(savedInstanceState);
        // Aperta da un file .ricetta o da «Condividi»: il JavaScript lo chiede all'avvio.
        keep(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // App già aperta: si avvisa il JavaScript, che chiede subito cosa è arrivato.
        if (keep(intent) && getBridge() != null) getBridge().triggerWindowJSEvent("riccyincoming");
    }

    private static boolean keep(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        if (!Intent.ACTION_VIEW.equals(action) && !Intent.ACTION_SEND.equals(action)) return false;
        RiccyPlugin.pending = intent;
        return true;
    }
}
