package com.oss.businessowner

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.oss.businessowner.data.ApiConfig
import com.oss.businessowner.data.SecureSessionStore

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        super.onCreate(savedInstanceState)
        val sessionStore = SecureSessionStore(applicationContext)
        val api = ApiConfig.create(sessionStore)

        setContent {
            val phone = remember { mutableStateOf("") }
            val code = remember { mutableStateOf("") }
            val status = remember { mutableStateOf("Sign in with your OSS mobile number") }
            val challengeId = remember { mutableStateOf("") }

            MaterialTheme {
                Column(
                    modifier = Modifier.fillMaxSize().padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text("OSS Business Owner", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(
                        value = phone.value,
                        onValueChange = { phone.value = it },
                        label = { Text("Mobile number") },
                    )
                    Button(onClick = {
                        status.value = "OTP flow requires the configured OSS API and backend session."
                    }) { Text("Request OTP") }
                    OutlinedTextField(
                        value = code.value,
                        onValueChange = { code.value = it },
                        label = { Text("Verification code") },
                        enabled = challengeId.value.isNotEmpty(),
                    )
                    Text(status.value)
                }
            }
        }
    }
}
