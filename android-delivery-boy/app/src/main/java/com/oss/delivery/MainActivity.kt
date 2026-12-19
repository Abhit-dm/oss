package com.oss.delivery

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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val phone = remember { mutableStateOf("") }
            val status = remember { mutableStateOf("Delivery Boy sign-in") }
            MaterialTheme {
                Column(modifier = Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("OSS Delivery", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(value = phone.value, onValueChange = { phone.value = it }, label = { Text("Mobile number") })
                    Button(onClick = { status.value = "OTP and assignment APIs require the configured OSS HTTPS API." }) {
                        Text("Continue")
                    }
                    Text(status.value)
                }
            }
        }
    }
}
