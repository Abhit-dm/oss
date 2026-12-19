package com.oss.superadmin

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

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val phone = remember { mutableStateOf("") }
            val status = remember { mutableStateOf("Authorized Super Admin sign-in") }
            MaterialTheme {
                Column(
                    modifier = Modifier.fillMaxSize().padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text("OSS Super Admin", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(value = phone.value, onValueChange = { phone.value = it }, label = { Text("Mobile or email") })
                    Button(onClick = { status.value = "OTP flow requires the existing OSS API and verified role." }) {
                        Text("Continue securely")
                    }
                    Text(status.value)
                }
            }
        }
    }
}
