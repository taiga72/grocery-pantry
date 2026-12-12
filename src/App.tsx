import { Navigate, Route, Routes } from 'react-router-dom';
import { AppSkeleton } from './components/Skeleton';
import { BottomNav } from './components/BottomNav';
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
            <Route path="/" element={<Home />} />
            <Route path="/list" element={<ShoppingList />} />
            <Route path="/pantry" element={<Pantry />} />
            <Route path="/pantry/buy/:key" element={<BuyDetails />} />
            <Route path="/pantry/item/:id" element={<ItemDetails />} />
            <Route path="/meals" element={<Meals />} />
            <Route path="/budget" element={<Budget />} />
            <Route path="/scan" element={<Scan />} />
            <Route path="/scan/review" element={<ReceiptReview />} />
            <Route path="/trips" element={<Trips />} />
            <Route path="/trips/:id" element={<TripDetails />} />
            <Route path="/reminders" element={<Reminders />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/categories" element={<CategorySettings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <BottomNav />
          <PullToRefresh />
        </>
      );
  }
}
