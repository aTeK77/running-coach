# Background Workout Functionality

This document explains how the Running Coach app continues working even when the app is in the background or the device is locked.

## Features

### 1. Service Worker
- **Location**: `/public/sw.js`
- **Purpose**: Handles background processing, workout timing, and notifications
- **Capabilities**:
  - Continues workout timing when app is in background
  - Shows notifications for workout step changes
  - Caches workout data for offline access
  - Handles background sync for workout updates

### 2. Background Sync API
- **Implementation**: Uses the Background Sync API to continue workout timing
- **Benefits**: 
  - Workout continues even when app is minimized
  - Accurate timing maintained in background
  - Automatic step advancement based on time/distance

### 3. Periodic Background Sync
- **Frequency**: Every 30 seconds when workout is active
- **Purpose**: Updates workout state and shows notifications
- **Fallback**: Local notifications if service worker unavailable

### 4. Workout State Persistence
- **Storage**: IndexedDB via Cache API
- **Recovery**: Automatically restores workout state when app is reopened
- **Data**: Includes current step, remaining time, distance covered, etc.

## How It Works

### Starting a Workout
1. User starts workout in the app
2. Service worker is notified via message
3. Workout data is cached locally
4. Background sync is registered
5. Periodic sync is activated

### During Background Execution
1. Service worker continues timing in background
2. GPS tracking continues (if enabled)
3. Step advancement happens automatically
4. Notifications are shown for step changes
5. Workout state is updated in cache

### Returning to App
1. App detects it's no longer in background
2. Workout state is restored from cache
3. UI updates to reflect current progress
4. Background sync continues seamlessly

## Browser Support

### Fully Supported
- Chrome/Edge (desktop and mobile)
- Samsung Internet
- Opera

### Partially Supported
- Firefox (basic service worker, no background sync)
- Safari (basic service worker, limited background features)

### Not Supported
- Internet Explorer
- Older mobile browsers

## User Experience

### Notifications
- **Step Changes**: Shows current step and target
- **Workout Start/Stop**: Confirms workout status
- **Background Status**: Indicates when running in background

### Visual Indicators
- **Background Sync Status**: Shows if background processing is active
- **Running in Background**: Indicates when app is minimized
- **GPS Status**: Shows location tracking status

### Offline Support
- **Cached Workouts**: Can view and edit saved workouts offline
- **User Settings**: Paces and preferences cached locally
- **Workout History**: Basic workout data available offline

## Technical Implementation

### Service Worker Events
```javascript
// Install - Cache essential resources
self.addEventListener('install', (event) => { ... });

// Activate - Clean up old caches
self.addEventListener('activate', (event) => { ... });

// Background sync - Continue workout timing
self.addEventListener('sync', (event) => { ... });

// Periodic sync - Regular updates
self.addEventListener('periodicsync', (event) => { ... });
```

### Message Passing
```javascript
// Main thread to service worker
sw.postMessage({
  type: 'WORKOUT_START',
  workout: workoutData
});

// Service worker to main thread
self.clients.postMessage({
  type: 'WORKOUT_UPDATE',
  data: updatedData
});
```

### Cache Management
```javascript
// Store workout data
await cache.put('workout-session', response);

// Retrieve workout data
const workoutData = await cache.match('workout-session');

// Clear workout data
await cache.delete('workout-session');
```

## Configuration

### Manifest File
- **Location**: `/public/manifest.json`
- **Permissions**: geolocation, notifications, background-sync
- **Display**: standalone (app-like experience)
- **Theme**: Blue color scheme

### Service Worker Registration
- **Automatic**: Happens when app loads
- **Permission Request**: Notifications and background sync
- **Fallback**: Local notifications if service worker fails

## Troubleshooting

### Common Issues

#### Background Sync Not Working
1. Check browser support
2. Verify permissions are granted
3. Check service worker registration
4. Look for console errors

#### Notifications Not Showing
1. Check notification permission
2. Verify service worker is active
3. Check browser notification settings
4. Test with local notifications

#### Workout State Not Restoring
1. Check cache storage
2. Verify service worker messages
3. Check for JavaScript errors
4. Clear cache and retry

### Debug Mode
Enable debug logging by setting:
```javascript
localStorage.setItem('debug-background', 'true');
```

## Performance Considerations

### Battery Usage
- **GPS**: High impact, only active during workouts
- **Background Sync**: Low impact, minimal processing
- **Notifications**: Minimal impact

### Memory Usage
- **Cache**: ~1-5MB for workout data
- **Service Worker**: ~2-10MB depending on complexity
- **State Management**: Minimal memory footprint

### Network Usage
- **Background Sync**: Minimal, only when needed
- **GPS**: No network usage
- **Cache**: Local storage only

## Future Enhancements

### Planned Features
- **Smart Notifications**: Based on workout intensity
- **Background GPS**: More efficient location tracking
- **Offline Maps**: Cached map data for workouts
- **Social Sharing**: Background workout updates

### API Improvements
- **Push Notifications**: Server-sent workout reminders
- **Background Fetch**: Pre-load workout data
- **Periodic Sync**: More frequent updates
- **Web Bluetooth**: Heart rate monitor integration

## Security Considerations

### Permissions
- **Geolocation**: Only when workout is active
- **Notifications**: User must grant permission
- **Background Sync**: Limited to workout operations

### Data Privacy
- **Local Storage**: All workout data stays on device
- **No Tracking**: No analytics or user tracking
- **Secure**: Uses HTTPS and secure APIs

## Testing

### Manual Testing
1. Start a workout
2. Minimize the app
3. Wait for step changes
4. Check notifications
5. Return to app
6. Verify state restoration

### Automated Testing
- Service worker registration
- Cache operations
- Message passing
- Background sync
- Notification display

## Support

For issues or questions about background workout functionality:
1. Check browser console for errors
2. Verify browser compatibility
3. Test with different workout types
4. Check device settings and permissions
