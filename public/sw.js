// Service Worker for Running Coach App
// Handles background workout timing and notifications

const CACHE_NAME = 'running-coach-v1';
const WORKOUT_CACHE_KEY = 'workout-session';

// Install event - cache essential resources
self.addEventListener('install', (event) => {
  console.log('Service Worker installing...');
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('Service Worker activating...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Background sync for workout timing
self.addEventListener('sync', (event) => {
  if (event.tag === 'workout-sync') {
    console.log('Background sync triggered for workout');
    event.waitUntil(handleWorkoutSync());
  }
});

// Handle workout sync in background
async function handleWorkoutSync() {
  try {
    // Get workout data from cache
    const workoutData = await getWorkoutFromCache();
    if (!workoutData) {
      console.log('No workout data found in cache');
      return;
    }

    // Continue workout timing in background
    await continueWorkoutInBackground(workoutData);
    
    // Show notification if workout step changes
    await showWorkoutNotification(workoutData);
    
  } catch (error) {
    console.error('Error in workout sync:', error);
  }
}

// Get workout data from cache
async function getWorkoutFromCache() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(WORKOUT_CACHE_KEY);
    if (response) {
      return await response.json();
    }
  } catch (error) {
    console.error('Error getting workout from cache:', error);
  }
  return null;
}

// Continue workout timing in background
async function continueWorkoutInBackground(workoutData) {
  const { steps, currentStepIndex, startTime, remainingTime } = workoutData;
  
  if (!steps || currentStepIndex >= steps.length) {
    console.log('Workout completed or invalid step index');
    return;
  }

  const currentStep = steps[currentStepIndex];
  const now = Date.now();
  const elapsed = Math.floor((now - startTime) / 1000);
  
  // Calculate remaining time for current step
  if (currentStep.mode === 'time' || currentStep.mode === 'rest') {
    const stepDuration = currentStep.durationSec || 0;
    const stepElapsed = Math.min(elapsed, stepDuration);
    const stepRemaining = Math.max(0, stepDuration - stepElapsed);
    
    // Update remaining time
    workoutData.remainingTime = stepRemaining;
    
    // Check if step should advance
    if (stepElapsed >= stepDuration) {
      workoutData.currentStepIndex = Math.min(currentStepIndex + 1, steps.length - 1);
      workoutData.startTime = now;
      
      // Cache updated workout data
      await cacheWorkoutData(workoutData);
      
      // Show notification for next step
      if (workoutData.currentStepIndex < steps.length) {
        const nextStep = steps[workoutData.currentStepIndex];
        await showStepNotification(nextStep, workoutData.currentStepIndex + 1);
      }
    }
  }
  
  // Cache updated workout data
  await cacheWorkoutData(workoutData);
}

// Cache workout data
async function cacheWorkoutData(workoutData) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = new Response(JSON.stringify(workoutData), {
      headers: { 'Content-Type': 'application/json' }
    });
    await cache.put(WORKOUT_CACHE_KEY, response);
  } catch (error) {
    console.error('Error caching workout data:', error);
  }
}

// Show workout notification
async function showWorkoutNotification(workoutData) {
  try {
    const { steps, currentStepIndex } = workoutData;
    if (currentStepIndex < steps.length) {
      const currentStep = steps[currentStepIndex];
      await showStepNotification(currentStep, currentStepIndex + 1);
    }
  } catch (error) {
    console.error('Error showing workout notification:', error);
  }
}

// Show step notification
async function showStepNotification(step, stepNumber) {
  try {
    const title = `Step ${stepNumber}: ${step.text}`;
    let body = '';
    
    if (step.mode === 'time' || step.mode === 'rest') {
      const duration = step.durationSec || 0;
      const minutes = Math.floor(duration / 60);
      const seconds = duration % 60;
      body = `Duration: ${minutes}:${seconds.toString().padStart(2, '0')}`;
    } else if (step.mode === 'distance') {
      const distance = step.targetDistanceKm || 0;
      body = `Target: ${distance.toFixed(2)} km`;
    }
    
    if (step.targetPace) {
      body += ` @ ${step.targetPace} pace`;
    }
    
    await self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'workout-step',
      requireInteraction: false,
      silent: false,
      vibrate: [200, 100, 200]
    });
  } catch (error) {
    console.error('Error showing step notification:', error);
  }
}

// Handle push notifications
self.addEventListener('push', (event) => {
  console.log('Push notification received:', event);
  
  if (event.data) {
    try {
      const data = event.data.json();
      event.waitUntil(
        self.registration.showNotification(data.title || 'Running Coach', {
          body: data.body || 'You have a new notification',
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: data
        })
      );
    } catch (error) {
      console.error('Error parsing push data:', error);
    }
  }
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  console.log('Notification clicked:', event);
  
  event.notification.close();
  
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      // Focus existing window if available
      for (const client of clientList) {
        if (client.url.includes('/workout/execute') && 'focus' in client) {
          return client.focus();
        }
      }
      
      // Open new window if none exists
      if (clients.openWindow) {
        return clients.openWindow('/workout/execute');
      }
    })
  );
});

// Handle background fetch for workout data
self.addEventListener('backgroundfetchsuccess', (event) => {
  console.log('Background fetch successful:', event);
  
  event.waitUntil(
    event.registration.matchAll().then((records) => {
      records.forEach((record) => {
        if (record.fetched) {
          console.log('Background fetch completed for:', record.id);
        }
      });
    })
  );
});

// Handle fetch events for offline support
self.addEventListener('fetch', (event) => {
  // Handle workout API requests
  if (event.request.url.includes('/api/workouts') || 
      event.request.url.includes('/api/users/me')) {
    event.respondWith(
      fetch(event.request).catch(() => {
        // Return cached response if available
        return caches.match(event.request);
      })
    );
  }
});

// Periodic background sync for workout updates
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'workout-update') {
    console.log('Periodic sync triggered for workout');
    event.waitUntil(updateWorkoutInBackground());
  }
});

// Update workout in background
async function updateWorkoutInBackground() {
  try {
    const workoutData = await getWorkoutFromCache();
    if (workoutData && workoutData.running) {
      await continueWorkoutInBackground(workoutData);
    }
  } catch (error) {
    console.error('Error updating workout in background:', error);
  }
}

// Handle message events from main thread
self.addEventListener('message', (event) => {
  console.log('Service Worker received message:', event.data);
  
  if (event.data && event.data.type === 'WORKOUT_START') {
    event.waitUntil(handleWorkoutStart(event.data.workout));
  } else if (event.data && event.data.type === 'WORKOUT_STOP') {
    event.waitUntil(handleWorkoutStop());
  } else if (event.data && event.data.type === 'WORKOUT_UPDATE') {
    event.waitUntil(handleWorkoutUpdate(event.data.workout));
  }
});

// Handle workout start
async function handleWorkoutStart(workoutData) {
  try {
    // Cache workout data
    await cacheWorkoutData(workoutData);
    
    // Request background sync
    if ('serviceWorker' in navigator && 'sync' in window.ServiceWorkerRegistration.prototype) {
      const registration = await navigator.serviceWorker.ready;
      await registration.sync.register('workout-sync');
    }
    
    // Request periodic sync if supported
    if ('periodicSync' in window) {
      try {
        const registration = await navigator.serviceWorker.ready;
        await registration.periodicSync.register('workout-update', {
          minInterval: 30000 // 30 seconds
        });
      } catch (error) {
        console.log('Periodic sync not supported:', error);
      }
    }
    
    console.log('Workout started and cached');
  } catch (error) {
    console.error('Error starting workout:', error);
  }
}

// Handle workout stop
async function handleWorkoutStop() {
  try {
    // Clear workout cache
    const cache = await caches.open(CACHE_NAME);
    await cache.delete(WORKOUT_CACHE_KEY);
    
    // Unregister periodic sync
    if ('periodicSync' in window) {
      try {
        const registration = await navigator.serviceWorker.ready;
        await registration.periodicSync.unregister('workout-update');
      } catch (error) {
        console.log('Error unregistering periodic sync:', error);
      }
    }
    
    console.log('Workout stopped and cache cleared');
  } catch (error) {
    console.error('Error stopping workout:', error);
  }
}

// Handle workout update
async function handleWorkoutUpdate(workoutData) {
  try {
    await cacheWorkoutData(workoutData);
    console.log('Workout updated in cache');
  } catch (error) {
    console.error('Error updating workout:', error);
  }
}
