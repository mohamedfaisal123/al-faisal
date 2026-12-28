package com.alfaisal.app;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import org.json.JSONObject;

/** Email + name sign in, exactly like the site: no password, no verification. */
public class LoginActivity extends AppCompatActivity {

    private EditText emailField;
    private EditText nameField;
    private TextView errorView;
    private Button enterButton;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Api.init(this);
        if (Api.signedIn()) {
            goToSpace();
            return;
        }
        setContentView(R.layout.activity_login);

        emailField = findViewById(R.id.email);
        nameField = findViewById(R.id.name);
        errorView = findViewById(R.id.error);
        enterButton = findViewById(R.id.enter);

        enterButton.setOnClickListener(v -> submit());
    }

    private void submit() {
        String email = emailField.getText().toString().trim();
        String name = nameField.getText().toString().trim();
        if (!email.contains("@")) {
            showError("اكتب بريدًا إلكترونيًا صحيحًا");
            return;
        }
        errorView.setVisibility(View.GONE);
        enterButton.setEnabled(false);
        enterButton.setText("جارٍ الدخول…");

        JSONObject body = new JSONObject();
        try {
            body.put("email", email);
            body.put("name", name);
        } catch (Exception ignored) {
            // never happens with two strings
        }

        Api.post("/api/auth/signup", body, (ok, status, response) -> {
            enterButton.setEnabled(true);
            enterButton.setText(R.string.enter);
            if (ok && response != null) {
                Api.saveUser(response.optJSONObject("user"));
                goToSpace();
            } else if (status == 403) {
                showError("هذا الحساب موقوف من إدارة الموقع.");
            } else if (status == 400) {
                showError(response != null ? response.optString("error", "صيغة غير صحيحة") : "صيغة غير صحيحة");
            } else {
                showError(getString(R.string.no_connection));
            }
        });
    }

    private void showError(String message) {
        errorView.setText(message);
        errorView.setVisibility(View.VISIBLE);
    }

    private void goToSpace() {
        startActivity(new Intent(this, SpaceActivity.class));
        finish();
    }
}
