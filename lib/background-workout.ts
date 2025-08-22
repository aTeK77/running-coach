// Background Workout Management Utilities
// Handles service worker registration and background workout functionality

// Define proper types for workout steps
interface WorkoutStep {
  idx: number;
  mode: 'time' | 'distance' | 'rest';
  durationSec?: number;
  targetDistanceKm?: number;
  text: string;
  pace?: string;
}

// Extend ServiceWorkerRegistration with additional properties
interface ExtendedServiceWorkerRegistration extends ServiceWorkerRegistration {
  sync?: {
    register(tag: string): Promise<void>;
  };
  periodicSync?: {
    register(tag: string, options: { minInterval: number }): Promise<void>;
    unregister(tag: string): Promise<void>;
  };
}

export interface BackgroundWorkoutData {
  steps: WorkoutStep[];
  currentStepIndex: number;
  startTime: number;
  remainingTime?: number;
  running: boolean;
  workoutName: string;
  totalSteps: number;
  coveredKm?: number;
  stepCoveredKm?: number;
}

// Helper function to check if we're in a browser environment
function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof navigator !== 'undefined';
}

class BackgroundWorkoutManager {
  private swRegistration: ServiceWorkerRegistration | null = null;
  private isSupported: boolean = false;

  constructor() {
    // Only check browser APIs if we're in a browser environment
    if (isBrowser()) {
      this.isSupported = 'serviceWorker' in navigator && 'BackgroundSyncManager' in window;
    } else {
      this.isSupported = false;
    }
  }

  // Initialize service worker and request permissions
  async initialize(): Promise<boolean> {
    if (!isBrowser()) {
      console.log('Not in browser environment');
      return false;
    }
    
    if (!this.isSupported) {
      console.log('Background sync not supported in this browser');
      return false;
    }

    try {
      // Register service worker
      this.swRegistration = await navigator.serviceWorker.register('/sw.js');
      console.log('Service Worker registered:', this.swRegistration);

      // Wait for service worker to be ready
      await navigator.serviceWorker.ready;

      // Request notification permission
      if ('Notification' in window && Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          console.log('Notification permission denied');
        }
      }

      // Request background sync permission
      if ('permissions' in navigator) {
        try {
          const permission = await navigator.permissions.query({ name: 'background-sync' as PermissionName });
          if (permission.state === 'denied') {
            console.log('Background sync permission denied');
          }
        } catch (error) {
          console.log('Background sync permission query failed:', error);
        }
      }

      return true;
    } catch (error) {
      console.error('Failed to initialize background workout manager:', error);
      return false;
    }
  }

  // Start workout in background
  async startWorkout(workoutData: BackgroundWorkoutData): Promise<boolean> {
    if (!isBrowser()) {
      console.log('Not in browser environment');
      return false;
    }
    
    if (!this.swRegistration || !this.isSupported) {
      console.log('Background workout not supported');
      return false;
    }

    try {
      // Send message to service worker
      if (this.swRegistration.active) {
        this.swRegistration.active.postMessage({
          type: 'WORKOUT_START',
          workout: workoutData
        });
      }

      // Request background sync
      if ('sync' in this.swRegistration) {
        const extendedSW = this.swRegistration as ExtendedServiceWorkerRegistration;
        if (extendedSW.sync) {
          await extendedSW.sync.register('workout-sync');
          console.log('Background sync registered for workout');
        }
      }

      // Request periodic sync if supported
      if ('periodicSync' in this.swRegistration) {
        try {
          const extendedSW = this.swRegistration as ExtendedServiceWorkerRegistration;
          if (extendedSW.periodicSync) {
            await extendedSW.periodicSync.register('workout-update', {
              minInterval: 30000 // 30 seconds
            });
            console.log('Periodic sync registered for workout');
          }
        } catch (error) {
          console.log('Periodic sync not supported:', error);
        }
      }

      return true;
    } catch (error) {
      console.error('Failed to start background workout:', error);
      return false;
    }
  }

  // Stop workout in background
  async stopWorkout(): Promise<boolean> {
    if (!isBrowser()) {
      console.log('Not in browser environment');
      return false;
    }
    
    if (!this.swRegistration || !this.isSupported) {
      return false;
    }

    try {
      // Send message to service worker
      if (this.swRegistration.active) {
        this.swRegistration.active.postMessage({
          type: 'WORKOUT_STOP'
        });
      }

      // Unregister periodic sync
      if ('periodicSync' in this.swRegistration) {
        try {
          const extendedSW = this.swRegistration as ExtendedServiceWorkerRegistration;
          if (extendedSW.periodicSync) {
            await extendedSW.periodicSync.unregister('workout-update');
            console.log('Periodic sync unregistered');
          }
        } catch (error) {
          console.log('Error unregistering periodic sync:', error);
        }
      }

      return true;
    } catch (error) {
      console.error('Failed to stop background workout:', error);
      return false;
    }
  }

  // Update workout data in background
  async updateWorkout(workoutData: BackgroundWorkoutData): Promise<boolean> {
    if (!isBrowser()) {
      console.log('Not in browser environment');
      return false;
    }
    
    if (!this.swRegistration || !this.isSupported) {
      return false;
    }

    try {
      // Send message to service worker
      if (this.swRegistration.active) {
        this.swRegistration.active.postMessage({
          type: 'WORKOUT_UPDATE',
          workout: workoutData
        });
      }

      return true;
    } catch (error) {
      console.error('Failed to update background workout:', error);
      return false;
    }
  }

  // Check if background sync is supported
  isBackgroundSyncSupported(): boolean {
    if (!isBrowser()) return false;
    return this.isSupported && !!this.swRegistration;
  }

  // Get service worker registration
  getRegistration(): ServiceWorkerRegistration | null {
    if (!isBrowser()) return null;
    return this.swRegistration;
  }

  // Check if service worker is active
  isActive(): boolean {
    if (!isBrowser()) return false;
    return !!this.swRegistration?.active;
  }

  // Listen for service worker messages
  onMessage(callback: (event: MessageEvent) => void): void {
    if (!isBrowser()) return;
    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', callback);
    }
  }

  // Remove message listener
  offMessage(callback: (event: MessageEvent) => void): void {
    if (!isBrowser()) return;
    if (navigator.serviceWorker) {
      navigator.serviceWorker.removeEventListener('message', callback);
    }
  }

  // Request notification permission
  async requestNotificationPermission(): Promise<NotificationPermission> {
    if (!isBrowser()) return 'denied';
    if (!('Notification' in window)) {
      return 'denied';
    }

    if (Notification.permission === 'default') {
      return await Notification.requestPermission();
    }

    return Notification.permission;
  }

  // Show local notification (fallback when service worker is not available)
  showLocalNotification(title: string, options?: NotificationOptions): boolean {
    if (!isBrowser()) return false;
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return false;
    }

    try {
      new Notification(title, options);
      return true;
    } catch (error) {
      console.error('Failed to show local notification:', error);
      return false;
    }
  }

  // Check if app is in background
  isInBackground(): boolean {
    if (!isBrowser()) return false;
    return document.hidden || document.visibilityState === 'hidden';
  }

  // Listen for visibility changes
  onVisibilityChange(callback: (isHidden: boolean) => void): () => void {
    if (!isBrowser()) {
      return () => {}; // Return no-op cleanup function
    }
    
    const handleVisibilityChange = () => {
      callback(document.hidden);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    // Return cleanup function
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }

  // Get workout data from cache
  async getWorkoutFromCache(): Promise<BackgroundWorkoutData | null> {
    if (!isBrowser()) return null;
    if (!this.isSupported) {
      return null;
    }

    try {
      const cache = await caches.open('running-coach-v1');
      const response = await cache.match('workout-session');
      if (response) {
        return await response.json();
      }
    } catch (error) {
      console.error('Error getting workout from cache:', error);
    }
    return null;
  }

  // Cache workout data
  async cacheWorkoutData(workoutData: BackgroundWorkoutData): Promise<boolean> {
    if (!isBrowser()) {
      return false;
    }

    try {
      const cache = await caches.open('running-coach-v1');
      const response = new Response(JSON.stringify(workoutData), {
        headers: { 'Content-Type': 'application/json' }
      });
      await cache.put('workout-session', response);
      return true;
    } catch (error) {
      console.error('Error caching workout data:', error);
      return false;
    }
  }

  // Clear workout cache
  async clearWorkoutCache(): Promise<boolean> {
    if (!isBrowser()) {
      return false;
    }

    try {
      const cache = await caches.open('running-coach-v1');
      await cache.delete('workout-session');
      return true;
    } catch (error) {
      console.error('Error clearing workout cache:', error);
      return false;
    }
  }
}

// Create singleton instance
export const backgroundWorkoutManager = new BackgroundWorkoutManager();

// Export utility functions
export const initializeBackgroundWorkout = () => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.initialize();
};

export const startBackgroundWorkout = (workoutData: BackgroundWorkoutData) => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.startWorkout(workoutData);
};

export const stopBackgroundWorkout = () => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.stopWorkout();
};

export const updateBackgroundWorkout = (workoutData: BackgroundWorkoutData) => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.updateWorkout(workoutData);
};

export const isBackgroundWorkoutSupported = () => {
  if (!isBrowser()) return false;
  return backgroundWorkoutManager.isBackgroundSyncSupported();
};

export const getWorkoutFromCache = () => {
  if (!isBrowser()) return Promise.resolve(null);
  return backgroundWorkoutManager.getWorkoutFromCache();
};

export const cacheWorkoutData = (workoutData: BackgroundWorkoutData) => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.cacheWorkoutData(workoutData);
};

export const clearWorkoutCache = () => {
  if (!isBrowser()) return Promise.resolve(false);
  return backgroundWorkoutManager.clearWorkoutCache();
};

export const showLocalNotification = (title: string, options?: NotificationOptions) => {
  if (!isBrowser()) return false;
  return backgroundWorkoutManager.showLocalNotification(title, options);
};

export const isInBackground = () => {
  if (!isBrowser()) return false;
  return backgroundWorkoutManager.isInBackground();
};

export const onVisibilityChange = (callback: (isHidden: boolean) => void) => {
  if (!isBrowser()) return () => {};
  return backgroundWorkoutManager.onVisibilityChange(callback);
};
