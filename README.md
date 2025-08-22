# Running Coach - Professional Running Workout Coach

A professional running workout coach application built with Next.js that provides GPS tracking, interval training, and **background workout processing** - your workout continues even when the app is minimized or your device is locked!

## 🚀 Key Features

- **🏃‍♂️ Workout Builder**: Create custom interval workouts using a simple DSL
- **📍 GPS Tracking**: Real-time distance and pace monitoring
- **⏱️ Background Processing**: Workouts continue running in the background
- **🔔 Smart Notifications**: Get notified of step changes and workout progress
- **💾 Offline Support**: Workout data cached locally for offline access
- **📱 PWA Ready**: Installable as a native app with full background capabilities

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## 🔧 Background Workout Functionality

The app uses advanced web technologies to keep your workouts running even when the app is in the background:

- **Service Worker**: Handles background processing and workout timing
- **Background Sync API**: Continues workout execution when minimized
- **Periodic Sync**: Updates workout state every 30 seconds
- **Local Notifications**: Keeps you informed of workout progress
- **State Persistence**: Automatically restores workout state when returning to app

For detailed information about background functionality, see [BACKGROUND_WORKOUT_README.md](./BACKGROUND_WORKOUT_README.md).

## 🌐 Browser Support

- **Full Support**: Chrome, Edge, Samsung Internet, Opera
- **Partial Support**: Firefox, Safari
- **Not Supported**: Internet Explorer, older mobile browsers

## 📚 Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [Progressive Web Apps](https://web.dev/progressive-web-apps/) - learn about PWA features
- [Background Sync API](https://web.dev/background-sync/) - understand background processing

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
