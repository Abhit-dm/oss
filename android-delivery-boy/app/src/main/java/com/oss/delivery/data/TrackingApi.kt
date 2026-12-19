package com.oss.delivery.data

object TrackingApi {
    // Tracking network calls must use the centralized /api/v1/tracking/* endpoints.
    // Android implementation must start/stop only for an active authorized assignment.
    const val createSessionPath = "/api/v1/tracking/sessions"
    const val locationUpdatePath = "/api/v1/tracking/sessions/{sessionId}/location"
    const val stopSessionPath = "/api/v1/tracking/sessions/{sessionId}/stop"
}
