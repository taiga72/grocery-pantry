import { Navigate, Route, Routes } from 'react-router-dom';
import { AppSkeleton } from './components/Skeleton';
import { BottomNav } from './components/BottomNav';
import { Dishes } from './screens/meals/Dishes';
import { Intro } from './lib/intro';
import { SnackbarProvider } from './components/Snackbar';
import { PullToRefresh } from './components/PullToRefresh';
import { useHousehold } from './data/HouseholdContext';
import { supabase } from './lib/supabase';
import { Budget } from './screens/Budget';
import { Home } from './screens/Home';
import { ItemDetails } from './screens/ItemDetails';
import { HouseholdSetup } from './screens/HouseholdSetup';
import { Meals } from './screens/Meals';
import { Pantry } from './screens/Pantry';
import { BuyDetails } from './screens/BuyDetails';
import { Reminders } from './screens/Reminders';
import { Scan } from './screens/Scan';
import { ReceiptReview } from './screens/scan/ReceiptReview';
import { TripDetails } from './screens/trips/TripDetails';
import { Trips } from './screens/trips/Trips';
import { CategorySettings, Settings } from './screens/Settings';
import { SetupNeeded } from './screens/SetupNeeded';
import { ShoppingList } from './screens/ShoppingList';
import { SignIn } from './screens/SignIn';

export function App() {
  return (
    <div className="app">
      <SnackbarProvider>{supabase ? <Gate /> : <SetupNeeded />}</SnackbarProvider>
    </div>
  );
}

function Gate() {
  const { status, error, reload } = useHousehold();
  switch (status) {
    case 'loading':
      return <AppSkeleton />;
    case 'signed-out':
      return <SignIn />;
    case 'no-household':
      return <HouseholdSetup />;
    case 'error':
      return (
        <main className="center-page">
          <h1>Couldn't load your lists</h1>
          <p role="alert">{error}</p>
          <button className="btn filled block" onClick={() => void reload()}>Try again</button>
        </main>
      );
    case 'ready':
      return (
        <>
          <Routes>
            <Route path="/" element={<Intro><Home /></Intro>} />
            <Route path="/list" element={<Intro><ShoppingList /></Intro>} />
            <Route path="/pantry" element={<Intro><Pantry /></Intro>} />
            <Route path="/pantry/buy/:key" element={<Intro><BuyDetails /></Intro>} />
            <Route path="/pantry/item/:id" element={<Intro><ItemDetails /></Intro>} />
            <Route path="/meals" element={<Intro><Meals /></Intro>} />
            <Route path="/meals/dishes" element={<Intro><Dishes /></Intro>} />
            <Route path="/budget" element={<Intro><Budget /></Intro>} />
            <Route path="/scan" element={<Intro><Scan /></Intro>} />
            <Route path="/scan/review" element={<Intro><ReceiptReview /></Intro>} />
            <Route path="/trips" element={<Intro><Trips /></Intro>} />
            <Route path="/trips/:id" element={<Intro><TripDetails /></Intro>} />
            <Route path="/reminders" element={<Intro><Reminders /></Intro>} />
            <Route path="/settings" element={<Intro><Settings /></Intro>} />
            <Route path="/settings/categories" element={<Intro><CategorySettings /></Intro>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <BottomNav />
          <PullToRefresh />
        </>
      );
  }
}
