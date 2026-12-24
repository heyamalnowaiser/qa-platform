package demo.rihla;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
  private int taps;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    TextView text = new TextView(this);
    text.setText("Taps: 0");
    Button button = new Button(this);
    button.setText("Tap me / اضغط");
    button.setOnClickListener(v -> {
      text.setText("Taps: " + (++taps));
      android.util.Log.i("Rihla", "tapped " + taps);
    });
    box.addView(text);
    box.addView(button);
    setContentView(box);
  }
}
