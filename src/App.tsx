import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { INITIAL_TRANSACTIONS, BUDGET_THRESHOLDS, INITIAL_CATEGORIES, AVAILABLE_ICONS, AVAILABLE_COLORS, formatCurrency } from './constants';
import { Transaction, TransactionType, BudgetThreshold, Category } from './types';
import { auth, db, loginWithGoogle, logout, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, getDoc, collection, getDocs, writeBatch, deleteDoc, getDocFromServer } from 'firebase/firestore';

type Screen = 'dashboard' | 'activity' | 'add' | 'charts' | 'settings';
type PeriodFilter = 'daily' | 'monthly' | 'yearly';

// Error Boundary Component
interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<any, any> {
  state: { hasError: boolean, error: Error | null };
  props: { children: React.ReactNode };

  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
    this.props = props;
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let displayMessage = "Something went wrong.";
      try {
        const firestoreError = JSON.parse(this.state.error?.message || "");
        if (firestoreError.error) {
          displayMessage = `Database Error: ${firestoreError.error}`;
        }
      } catch (e) {
        displayMessage = this.state.error?.message || displayMessage;
      }

      return (
        <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6 text-center">
          <span className="material-symbols-outlined text-6xl text-error mb-4">error</span>
          <h2 className="text-2xl font-bold text-primary mb-2">Oops!</h2>
          <p className="text-on-surface-variant mb-6">{displayMessage}</p>
          <button 
            onClick={() => window.location.reload()}
            className="bg-primary text-white px-6 py-3 rounded-2xl font-bold shadow-lg"
          >
            Reload Application
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<Screen>('dashboard');
  const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Validate connection to Firestore
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  const [isConfirmingErase, setIsConfirmingErase] = useState(false);
  const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);

  const handleBackup = async () => {
    if (!user) {
      try {
        await loginWithGoogle();
        return; // onAuthStateChanged will handle the rest
      } catch (error) {
        console.error("Login failed", error);
        return;
      }
    }

    setIsSyncing(true);
    try {
      const batch = writeBatch(db);
      
      // Save user profile
      const userRef = doc(db, 'users', user.uid);
      batch.set(userRef, {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        lastBackupAt: new Date().toISOString()
      }, { merge: true });

      // Save categories
      for (const cat of categories) {
        const catRef = doc(db, 'users', user.uid, 'categories', cat.id);
        batch.set(catRef, { ...cat, uid: user.uid });
      }

      // Save transactions
      for (const t of transactions) {
        const tRef = doc(db, 'users', user.uid, 'transactions', t.id);
        batch.set(tRef, { ...t, uid: user.uid });
      }

      await batch.commit();
      alert("Backup successful!");
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRestore = async () => {
    if (!user) return;
    setIsSyncing(true);
    try {
      // Restore categories
      const catsSnap = await getDocs(collection(db, 'users', user.uid, 'categories'));
      const restoredCats = catsSnap.docs.map(doc => doc.data() as Category);
      
      // Restore transactions
      const transSnap = await getDocs(collection(db, 'users', user.uid, 'transactions'));
      const restoredTrans = transSnap.docs.map(doc => doc.data() as Transaction);

      if (restoredCats.length > 0) setCategories(restoredCats);
      if (restoredTrans.length > 0) setTransactions(restoredTrans);
      
      alert("Data restored from cloud!");
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleEraseData = () => {
    setTransactions([]);
    setCategories(INITIAL_CATEGORIES);
  };

  const handleDeleteTransaction = (id: string) => {
    setTransactions(transactions.filter(t => t.id !== id));
    setTransactionToDelete(null);
  };

  const renderScreen = () => {
    switch (currentScreen) {
      case 'dashboard':
        return <Dashboard 
          transactions={transactions} 
          categories={categories} 
          onViewAll={() => setCurrentScreen('activity')}
          onDelete={(t) => setTransactionToDelete(t)}
        />;
      case 'activity':
        return <Activity 
          transactions={transactions} 
          categories={categories} 
          onDelete={(t) => setTransactionToDelete(t)}
        />;
      case 'add':
        return <AddTransaction 
          categories={categories}
          onAddCategory={(cat) => setCategories([...categories, cat])}
          onAdd={(t) => {
            setTransactions([t, ...transactions]);
            setCurrentScreen('activity');
          }} 
          onCancel={() => setCurrentScreen('dashboard')} 
        />;
      case 'charts':
        return <Charts transactions={transactions} categories={categories} />;
      case 'settings':
        return <Settings 
          categories={categories} 
          onAddCategory={(cat) => setCategories([...categories, cat])} 
          user={user}
          onLogin={loginWithGoogle}
          onLogout={logout}
          onBackup={handleBackup}
          onRestore={handleRestore}
          onEraseData={() => setIsConfirmingErase(true)}
          isSyncing={isSyncing}
        />;
      default:
        return <Dashboard 
          transactions={transactions} 
          categories={categories} 
          onViewAll={() => setCurrentScreen('activity')}
          onDelete={(t) => setTransactionToDelete(t)}
        />;
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-surface flex flex-col max-w-md mx-auto relative overflow-hidden shadow-2xl">
        {/* Confirmation Modals */}
        <AnimatePresence>
          {isConfirmingErase && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6"
            >
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="w-full max-w-sm bg-white p-8 rounded-[2.5rem] shadow-2xl text-center space-y-6"
              >
                <div className="w-20 h-20 bg-error/10 text-error rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="material-symbols-outlined text-4xl">warning</span>
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-extrabold font-headline text-primary tracking-tight">Erase All Data?</h3>
                  <p className="text-sm text-on-surface font-medium leading-relaxed">
                    This will permanently delete all transactions and reset categories from your device. This action cannot be undone.
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-4">
                  <button 
                    onClick={() => {
                      handleEraseData();
                      setIsConfirmingErase(false);
                    }}
                    className="w-full py-4 bg-error text-white rounded-2xl font-bold shadow-lg active:scale-95 transition-all"
                  >
                    Yes, Erase Everything
                  </button>
                  <button 
                    onClick={() => setIsConfirmingErase(false)}
                    className="w-full py-4 bg-surface-container text-primary rounded-2xl font-bold active:scale-95 transition-all"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}

          {transactionToDelete && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6"
            >
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="w-full max-w-sm bg-white p-8 rounded-[2.5rem] shadow-2xl text-center space-y-6"
              >
                <div className="w-20 h-20 bg-error/10 text-error rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="material-symbols-outlined text-4xl">delete</span>
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-extrabold font-headline text-primary tracking-tight">Delete Transaction?</h3>
                  <p className="text-sm text-on-surface font-medium leading-relaxed">
                    Are you sure you want to delete <span className="font-bold">"{transactionToDelete.title}"</span>? This action cannot be undone.
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-4">
                  <button 
                    onClick={() => handleDeleteTransaction(transactionToDelete.id)}
                    className="w-full py-4 bg-error text-white rounded-2xl font-bold shadow-lg active:scale-95 transition-all"
                  >
                    Yes, Delete
                  </button>
                  <button 
                    onClick={() => setTransactionToDelete(null)}
                    className="w-full py-4 bg-surface-container text-primary rounded-2xl font-bold active:scale-95 transition-all"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top App Bar */}
        <header className="fixed top-0 w-full max-w-md z-50 bg-white/70 backdrop-blur-md border-b border-black/5">
          <div className="flex justify-between items-center px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-surface-container overflow-hidden border-2 border-primary/10">
                {user ? (
                  <img 
                    src={user.photoURL || `https://picsum.photos/seed/${user.uid}/100/100`} 
                    alt="Profile" 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-primary/5">
                    <span className="material-symbols-outlined text-primary/40">person</span>
                  </div>
                )}
              </div>
              <div className="flex flex-col">
                <span className="text-xl font-extrabold text-primary tracking-tighter font-headline leading-none">My Daily Expenses</span>
                {user && <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest mt-1">Cloud Sync Active</span>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {user ? (
                <button 
                  onClick={logout}
                  className="p-2 rounded-full hover:bg-error/5 transition-colors text-error"
                  title="Logout"
                >
                  <span className="material-symbols-outlined">logout</span>
                </button>
              ) : (
                <button 
                  onClick={loginWithGoogle}
                  className="p-2 rounded-full hover:bg-primary/5 transition-colors text-primary"
                  title="Login with Google"
                >
                  <span className="material-symbols-outlined">login</span>
                </button>
              )}
            </div>
          </div>
        </header>

      <main className="flex-1 pt-20 pb-24 px-6 overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentScreen}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {renderScreen()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Nav Bar */}
      <nav className="fixed bottom-0 w-full max-w-md h-20 bg-white/80 backdrop-blur-xl border-t border-black/5 flex justify-around items-center px-4 pb-2 z-50 rounded-t-[24px]">
        <NavButton 
          active={currentScreen === 'dashboard'} 
          onClick={() => setCurrentScreen('dashboard')} 
          icon="dashboard" 
          label="Dashboard" 
        />
        <NavButton 
          active={currentScreen === 'activity'} 
          onClick={() => setCurrentScreen('activity')} 
          icon="receipt_long" 
          label="Activity" 
        />
        <button 
          onClick={() => setCurrentScreen('add')}
          className={`flex flex-col items-center justify-center w-14 h-14 -mt-8 rounded-2xl shadow-lg transition-all active:scale-90 ${
            currentScreen === 'add' ? 'bg-primary text-white' : 'bg-surface-container text-outline'
          }`}
        >
          <span className="material-symbols-outlined text-3xl">add_circle</span>
        </button>
        <NavButton 
          active={currentScreen === 'charts'} 
          onClick={() => setCurrentScreen('charts')} 
          icon="insights" 
          label="Charts" 
        />
        <NavButton 
          active={currentScreen === 'settings'} 
          onClick={() => setCurrentScreen('settings')} 
          icon="settings" 
          label="Settings" 
        />
      </nav>
    </div>
    </ErrorBoundary>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: string, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={`flex flex-col items-center justify-center px-4 py-2 transition-all active:scale-90 ${
        active ? 'text-primary scale-105' : 'text-outline'
      }`}
    >
      <span className={`material-symbols-outlined ${active ? 'font-fill' : ''}`} style={{ fontVariationSettings: active ? "'FILL' 1" : "'FILL' 0" }}>
        {icon}
      </span>
      <span className="font-headline text-[10px] font-bold uppercase tracking-wider mt-1">{label}</span>
    </button>
  );
}

function Dashboard({ transactions, categories, onViewAll, onDelete }: { 
  transactions: Transaction[], 
  categories: Category[], 
  onViewAll: () => void,
  onDelete: (t: Transaction) => void 
}) {
  const totalExpenses = transactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
  const totalIncome = transactions.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
  const balance = totalIncome - totalExpenses;

  return (
    <div className="space-y-8">
      {/* Hero Balance Card */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary to-primary-container p-8 text-white shadow-xl">
        <div className="relative z-10 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-widest opacity-80">Current Monthly Balance</p>
            <h1 className="text-5xl font-extrabold tracking-tight">{formatCurrency(balance)}</h1>
            <div className="flex items-center gap-2 text-secondary-container mt-2">
              <span className="material-symbols-outlined text-sm">arrow_upward</span>
              <span className="font-bold text-sm">+14.2% from last month</span>
            </div>
          </div>
          <div className="flex gap-4">
            <div className="flex-1 bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10">
              <p className="text-[10px] opacity-70 uppercase font-bold mb-1">Total Income</p>
              <p className="text-lg font-bold">{formatCurrency(totalIncome)}</p>
            </div>
            <div className="flex-1 bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/10">
              <p className="text-[10px] opacity-70 uppercase font-bold mb-1">Total Expenses</p>
              <p className="text-lg font-bold">{formatCurrency(totalExpenses)}</p>
            </div>
          </div>
        </div>
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-secondary/20 rounded-full blur-3xl"></div>
      </section>

      {/* Spending Heatmap */}
      <section className="bg-surface-container-lowest p-6 rounded-3xl shadow-sm">
        <h3 className="font-headline font-bold text-xl mb-4">Spending Heatmap</h3>
        <div className="space-y-4">
          {categories.filter(c => c.name !== 'Income').slice(0, 3).map((cat, idx) => {
            const spent = transactions.filter(t => t.category === cat.name && t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
            const total = transactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
            const progress = total > 0 ? (spent / total) * 100 : 0;
            return (
              <HeatmapItem key={cat.id} label={cat.name} amount={spent} progress={progress} color={cat.color} />
            );
          })}
        </div>
      </section>

      {/* Savings Goal */}
      <section className="bg-secondary-container/30 p-6 rounded-3xl relative overflow-hidden">
        <div className="relative z-10">
          <span className="material-symbols-outlined text-secondary text-3xl mb-2">savings</span>
          <h4 className="font-bold text-on-surface">Savings Goal Reached</h4>
          <p className="text-sm text-on-surface-variant mt-1">You've successfully set aside ₹5k for your vacation fund.</p>
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold font-headline">Recent Transactions</h2>
          <button onClick={onViewAll} className="text-primary font-bold text-sm hover:underline">View All</button>
        </div>
        <div className="space-y-2">
          {transactions.slice(0, 5).map(t => (
            <TransactionItem key={t.id} transaction={t} categories={categories} onDelete={onDelete} />
          ))}
        </div>
      </section>
    </div>
  );
}

function HeatmapItem({ label, amount, progress, color }: { label: string, amount: number, progress: number, color: string, key?: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-on-surface-variant font-medium">{label}</span>
        <span className="font-bold">{formatCurrency(amount)}</span>
      </div>
      <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          className={`h-full rounded-full ${color}`} 
        />
      </div>
    </div>
  );
}

function TransactionItem({ transaction, categories, onDelete }: { 
  transaction: Transaction, 
  categories?: Category[], 
  onDelete?: (t: Transaction) => void,
  key?: string 
}) {
  const isExpense = transaction.type === 'expense';
  const category = categories?.find(c => c.name === transaction.category);
  
  return (
    <div className="flex items-center justify-between p-4 rounded-2xl hover:bg-surface-container-low transition-colors group bg-surface-container-lowest shadow-sm">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${category?.color || 'bg-surface-container'} text-primary`}>
          <span className="material-symbols-outlined">
            {category?.icon || 'receipt_long'}
          </span>
        </div>
        <div>
          <h4 className="font-bold text-on-surface">{transaction.title}</h4>
          {transaction.description && transaction.description !== 'Manual Entry' && (
            <p className="text-[11px] text-on-surface-variant leading-tight mb-0.5">{transaction.description}</p>
          )}
          <p className="text-[10px] text-on-surface-variant font-medium">{transaction.time} • {transaction.category}</p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <p className={`font-bold text-lg ${isExpense ? 'text-tertiary' : 'text-secondary'}`}>
            {isExpense ? '-' : '+'}{formatCurrency(transaction.amount)}
          </p>
          <span className={`text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
            isExpense ? 'bg-tertiary-container/10 text-tertiary' : 'bg-secondary-container/10 text-secondary'
          }`}>
            {transaction.type}
          </span>
        </div>
        {onDelete && (
          <button 
            onClick={() => onDelete(transaction)}
            className="w-10 h-10 rounded-full flex items-center justify-center text-error opacity-0 group-hover:opacity-100 hover:bg-error/10 transition-all"
          >
            <span className="material-symbols-outlined text-xl">delete</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Activity({ transactions, categories, onDelete }: { 
  transactions: Transaction[], 
  categories: Category[],
  onDelete: (t: Transaction) => void
}) {
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<PeriodFilter>('daily');
  
  const filteredTransactions = transactions.filter(t => 
    t.title.toLowerCase().includes(search.toLowerCase()) ||
    t.category.toLowerCase().includes(search.toLowerCase()) ||
    t.description.toLowerCase().includes(search.toLowerCase())
  );

  const now = new Date();
  
  const getPeriodFiltered = () => {
    return filteredTransactions.filter(t => {
      const tDate = new Date(t.date);
      if (period === 'daily') {
        return tDate.toDateString() === now.toDateString();
      } else if (period === 'monthly') {
        return tDate.getMonth() === now.getMonth() && tDate.getFullYear() === now.getFullYear();
      } else {
        return tDate.getFullYear() === now.getFullYear();
      }
    });
  };

  const periodTransactions = getPeriodFiltered();

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.2em]">Transaction History</p>
        <h1 className="text-4xl font-extrabold text-primary font-headline tracking-tight">Activity</h1>
      </div>

      <div className="flex gap-4">
        <div className="flex-1 relative">
          <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant">search</span>
          <input 
            type="text" 
            placeholder="Search transactions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-12 pr-6 py-4 bg-surface-container-lowest border-none rounded-2xl shadow-sm focus:ring-2 focus:ring-primary/20 font-medium"
          />
        </div>
        <button className="w-14 h-14 bg-surface-container-lowest text-primary rounded-2xl flex items-center justify-center shadow-sm active:scale-90 transition-all">
          <span className="material-symbols-outlined">tune</span>
        </button>
      </div>

      {/* Period Filter */}
      <div className="flex p-1 bg-surface-container-lowest rounded-2xl shadow-sm">
        {(['daily', 'monthly', 'yearly'] as PeriodFilter[]).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
              period === p ? 'bg-primary text-white shadow-md' : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      <div className="space-y-8">
        <div className="space-y-4">
          <div className="flex items-center justify-between px-2">
            <h3 className="font-headline font-bold text-lg text-primary">
              {period === 'daily' ? 'Today' : period === 'monthly' ? 'This Month' : 'This Year'}
            </h3>
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">
              {periodTransactions.length} Entries
            </span>
          </div>
          <div className="space-y-3">
            {periodTransactions.length > 0 ? (
              periodTransactions.map(t => (
                <TransactionItem key={t.id} transaction={t} categories={categories} onDelete={onDelete} />
              ))
            ) : (
              <div className="p-12 text-center space-y-4 bg-surface-container-lowest rounded-[2rem] border-2 border-dashed border-outline-variant">
                <span className="material-symbols-outlined text-4xl text-outline-variant">history_toggle_off</span>
                <p className="text-sm font-medium text-on-surface-variant">No transactions found for this period.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AddTransaction({ categories, onAddCategory, onAdd, onCancel }: { 
  categories: Category[], 
  onAddCategory: (cat: Category) => void,
  onAdd: (t: Transaction) => void, 
  onCancel: () => void 
}) {
  const [amount, setAmount] = useState('0.00');
  const [type, setType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState(categories[0]?.name || 'General');
  const [description, setDescription] = useState('');
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState(AVAILABLE_ICONS[0]);
  const [newCategoryColor, setNewCategoryColor] = useState(AVAILABLE_COLORS[0].class);

  const handleKeypad = (val: string) => {
    if (val === 'backspace') {
      setAmount(prev => {
        const numeric = prev.replace('.', '');
        const next = numeric.slice(0, -1).padStart(3, '0');
        return (parseInt(next) / 100).toFixed(2);
      });
    } else if (val === '.') {
      // Do nothing for now as we handle decimals automatically
    } else {
      setAmount(prev => {
        const numeric = prev.replace('.', '');
        const next = (numeric + val).slice(-8); // Limit length
        return (parseInt(next) / 100).toFixed(2);
      });
    }
  };

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    const newCat: Category = {
      id: Math.random().toString(),
      name: newCategoryName,
      icon: newCategoryIcon,
      color: newCategoryColor
    };
    onAddCategory(newCat);
    setCategory(newCat.name);
    setIsAddingCategory(false);
    setNewCategoryName('');
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-160px)]">
      <div className="flex items-center justify-between mb-8">
        <button onClick={onCancel} className="p-2 rounded-full hover:bg-black/5">
          <span className="material-symbols-outlined">close</span>
        </button>
        <h2 className="font-headline font-bold text-lg">Add Transaction</h2>
        <div className="w-10" />
      </div>

      {/* Type Toggle */}
      <div className="bg-surface-container-high p-1 rounded-2xl flex mb-12">
        <button 
          onClick={() => setType('expense')}
          className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all ${type === 'expense' ? 'bg-primary text-white shadow-md' : 'text-on-surface-variant'}`}
        >
          Expense
        </button>
        <button 
          onClick={() => setType('income')}
          className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all ${type === 'income' ? 'bg-secondary text-white shadow-md' : 'text-on-surface-variant'}`}
        >
          Income
        </button>
      </div>

      {/* Amount Display */}
      <div className="flex-1 flex flex-col justify-center items-center py-8">
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-on-surface-variant mb-2">Amount to Settle</span>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold text-primary/40">₹</span>
          <span className={`text-7xl font-extrabold font-headline tracking-tighter ${type === 'expense' ? 'text-primary' : 'text-secondary'}`}>
            {amount}
          </span>
        </div>
      </div>

      {/* Categories */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-headline font-bold text-lg">Classification</h3>
          <button 
            onClick={() => setIsAddingCategory(true)}
            className="text-[10px] font-bold text-primary uppercase tracking-widest flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            New Category
          </button>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-4 no-scrollbar">
          {categories.map(cat => (
            <button 
              key={cat.id}
              onClick={() => setCategory(cat.name)}
              className={`flex-shrink-0 px-6 py-3 rounded-2xl font-bold text-sm transition-all flex items-center gap-2 ${
                category === cat.name ? (type === 'expense' ? 'bg-primary text-white shadow-lg' : 'bg-secondary text-white shadow-lg') : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-lg">
                {cat.icon}
              </span>
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Description Input */}
      <div className="mb-12">
        <h3 className="font-headline font-bold text-lg mb-4">Note</h3>
        <input 
          type="text" 
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add a description (optional)..."
          className="w-full px-6 py-4 bg-surface-container-low border-none rounded-2xl focus:ring-2 focus:ring-primary/20 font-medium text-sm"
        />
      </div>

      {/* Add Category Modal */}
      <AnimatePresence>
        {isAddingCategory && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 backdrop-blur-sm p-4"
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="w-full max-w-md bg-surface p-8 rounded-t-[3rem] shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-extrabold font-headline text-primary tracking-tight">New Classification</h3>
                <button onClick={() => setIsAddingCategory(false)} className="p-2 rounded-full hover:bg-black/5">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Category Name</label>
                  <input 
                    type="text" 
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Site Visits"
                    className="w-full px-6 py-4 bg-surface-container-low border-none rounded-2xl focus:ring-2 focus:ring-primary/20 font-bold text-lg"
                  />
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Choose Icon</label>
                  <div className="grid grid-cols-6 gap-3 max-h-32 overflow-y-auto p-2 no-scrollbar bg-surface-container-low rounded-2xl">
                    {AVAILABLE_ICONS.map(icon => (
                      <button 
                        key={icon}
                        onClick={() => setNewCategoryIcon(icon)}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                          newCategoryIcon === icon ? 'bg-primary text-white shadow-lg scale-110' : 'text-on-surface-variant hover:bg-surface-container'
                        }`}
                      >
                        <span className="material-symbols-outlined text-xl">{icon}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Theme Color</label>
                  <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                    {AVAILABLE_COLORS.map(color => (
                      <button 
                        key={color.class}
                        onClick={() => setNewCategoryColor(color.class)}
                        className={`w-10 h-10 rounded-full flex-shrink-0 transition-all border-4 ${
                          newCategoryColor === color.class ? 'border-primary scale-110' : 'border-transparent'
                        } ${color.class}`}
                        title={color.name}
                      />
                    ))}
                  </div>
                </div>

                <button 
                  onClick={handleAddCategory}
                  className="w-full py-5 bg-primary text-white rounded-[2rem] font-headline font-extrabold text-lg shadow-xl active:scale-95 transition-all"
                >
                  Create Category
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-3 mb-8">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, '.', 0, 'backspace'].map(key => (
          <button 
            key={key}
            onClick={() => handleKeypad(key.toString())}
            className={`h-16 rounded-2xl font-headline font-bold text-2xl flex items-center justify-center transition-all active:scale-90 ${
              key === 'backspace' ? 'bg-surface-container-low text-primary' : 'bg-surface-container-lowest text-on-surface shadow-sm'
            }`}
          >
            {key === 'backspace' ? <span className="material-symbols-outlined">backspace</span> : key}
          </button>
        ))}
      </div>

      <button 
        onClick={() => onAdd({
          id: Math.random().toString(),
          title: category,
          description: description || 'Manual Entry',
          amount: parseFloat(amount),
          type,
          category,
          date: new Date().toISOString().split('T')[0],
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        })}
        className={`w-full py-5 rounded-[2rem] font-headline font-extrabold text-lg text-white shadow-xl transition-all active:scale-95 flex items-center justify-center gap-3 ${
          type === 'expense' ? 'bg-primary' : 'bg-secondary'
        }`}
      >
        <span>Commit {type === 'expense' ? 'Expense' : 'Income'}</span>
        <span className="material-symbols-outlined">arrow_forward</span>
      </button>
    </div>
  );
}

function Charts({ transactions, categories }: { transactions: Transaction[], categories: Category[] }) {
  const [period, setPeriod] = useState<PeriodFilter>('monthly');
  const now = new Date();

  const getPeriodFiltered = () => {
    return transactions.filter(t => {
      const tDate = new Date(t.date);
      if (period === 'daily') {
        return tDate.toDateString() === now.toDateString();
      } else if (period === 'monthly') {
        return tDate.getMonth() === now.getMonth() && tDate.getFullYear() === now.getFullYear();
      } else {
        return tDate.getFullYear() === now.getFullYear();
      }
    });
  };

  const periodTransactions = getPeriodFiltered();
  const expenses = periodTransactions.filter(t => t.type === 'expense');
  const income = periodTransactions.filter(t => t.type === 'income');

  const totalExpenses = expenses.reduce((acc, t) => acc + t.amount, 0);
  const totalIncome = income.reduce((acc, t) => acc + t.amount, 0);

  // Group expenses by category for the chart
  const categoryData = categories
    .filter(cat => cat.name !== 'Income')
    .map(cat => {
      const amount = expenses
        .filter(t => t.category === cat.name)
        .reduce((acc, t) => acc + t.amount, 0);
      return {
        name: cat.name,
        amount,
        color: cat.color,
        icon: cat.icon
      };
    })
    .filter(d => d.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const getTrendData = () => {
    if (period === 'daily') {
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const dayTransactions = transactions.filter(t => t.date === dateStr);
        days.push({
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          income: dayTransactions.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
          expense: dayTransactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
        });
      }
      return days;
    } else if (period === 'monthly') {
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now);
        d.setMonth(d.getMonth() - i);
        const month = d.getMonth();
        const year = d.getFullYear();
        const monthTransactions = transactions.filter(t => {
          const td = new Date(t.date);
          return td.getMonth() === month && td.getFullYear() === year;
        });
        months.push({
          label: d.toLocaleDateString('en-US', { month: 'short' }),
          income: monthTransactions.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
          expense: monthTransactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
        });
      }
      return months;
    } else {
      const years = [];
      for (let i = 4; i >= 0; i--) {
        const year = now.getFullYear() - i;
        const yearTransactions = transactions.filter(t => new Date(t.date).getFullYear() === year);
        years.push({
          label: year.toString(),
          income: yearTransactions.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
          expense: yearTransactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
        });
      }
      return years;
    }
  };

  const trendData = getTrendData();
  const maxTrendValue = Math.max(...trendData.flatMap(d => [d.income, d.expense]), 100);

  const colorMap: Record<string, string> = {
    'bg-primary': 'var(--color-primary)',
    'bg-secondary': 'var(--color-secondary)',
    'bg-tertiary': 'var(--color-tertiary)',
    'bg-primary-container': 'var(--color-primary-container)',
    'bg-secondary-container': 'var(--color-secondary-container)',
    'bg-tertiary-container': 'var(--color-tertiary-container)',
    'bg-error': 'var(--color-error)',
    'bg-outline': 'var(--color-outline)',
  };

  return (
    <div className="space-y-8 pb-24">
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.2em]">Financial Insights</p>
        <h1 className="text-4xl font-extrabold text-primary font-headline tracking-tight">Analytics</h1>
      </div>

      {/* Period Filter */}
      <div className="flex p-1 bg-surface-container-lowest rounded-2xl shadow-sm">
        {(['daily', 'monthly', 'yearly'] as PeriodFilter[]).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
              period === p ? 'bg-primary text-white shadow-md' : 'text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Trend Chart */}
      <section className="bg-surface-container-lowest p-8 rounded-[2.5rem] shadow-sm space-y-6">
        <h3 className="font-headline font-bold text-xl text-primary">
          {period === 'daily' ? 'Weekly' : period === 'monthly' ? '6-Month' : '5-Year'} Trend
        </h3>
        <div className="h-48 flex items-end justify-between gap-2 pt-4">
          {trendData.map((d, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-2 group">
              <div className="w-full flex justify-center gap-1 h-32 items-end">
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: `${(d.income / maxTrendValue) * 100}%` }}
                  className="w-2 bg-secondary rounded-t-full"
                />
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: `${(d.expense / maxTrendValue) * 100}%` }}
                  className="w-2 bg-primary rounded-t-full"
                />
              </div>
              <span className="text-[10px] font-bold text-on-surface-variant uppercase">{d.label}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-center gap-6 pt-2">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-secondary" />
            <span className="text-[10px] font-bold text-on-surface-variant uppercase">Income</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-primary" />
            <span className="text-[10px] font-bold text-on-surface-variant uppercase">Expenses</span>
          </div>
        </div>
      </section>

      <section className="bg-surface-container-lowest p-8 rounded-[2.5rem] shadow-sm space-y-8">
        <div className="text-center space-y-2">
          <h3 className="font-headline font-bold text-xl text-primary">
            {period === 'daily' ? 'Daily' : period === 'monthly' ? 'Monthly' : 'Yearly'} Breakdown
          </h3>
          <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Total Expenses</p>
          <p className="text-5xl font-black text-primary tracking-tighter">{formatCurrency(totalExpenses)}</p>
        </div>

        <div className="relative aspect-square max-w-[240px] mx-auto">
          {/* Simple Donut Chart Visualization */}
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            {categoryData.length > 0 ? (
              categoryData.map((d, i) => {
                const total = categoryData.reduce((acc, curr) => acc + curr.amount, 0);
                const percentage = (d.amount / total) * 100;
                const prevPercentages = categoryData.slice(0, i).reduce((acc, curr) => acc + (curr.amount / total) * 100, 0);
                const strokeDasharray = `${percentage} ${100 - percentage}`;
                const strokeDashoffset = -prevPercentages;
                
                return (
                  <circle
                    key={d.name}
                    cx="50"
                    cy="50"
                    r="40"
                    fill="transparent"
                    stroke={colorMap[d.color] || 'var(--color-primary)'}
                    strokeWidth="12"
                    strokeDasharray={strokeDasharray}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-1000 ease-out"
                    pathLength="100"
                  />
                );
              })
            ) : (
              <circle cx="50" cy="50" r="40" fill="transparent" stroke="var(--color-surface-container)" strokeWidth="12" />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">Income</span>
            <span className="text-lg font-bold text-secondary">{formatCurrency(totalIncome)}</span>
          </div>
        </div>

        <div className="space-y-4">
          {categoryData.map(d => (
            <div key={d.name} className="flex items-center justify-between group">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${d.color} text-white shadow-sm`}>
                  <span className="material-symbols-outlined text-sm">{d.icon}</span>
                </div>
                <span className="text-sm font-bold text-on-surface">{d.name}</span>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-primary">{formatCurrency(d.amount)}</p>
                <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest">
                  {totalExpenses > 0 ? ((d.amount / totalExpenses) * 100).toFixed(1) : 0}%
                </p>
              </div>
            </div>
          ))}
          {categoryData.length === 0 && (
            <p className="text-center text-sm text-on-surface-variant italic py-4">No data to display for this period.</p>
          )}
        </div>
      </section>

      {/* Budget Thresholds */}
      <section className="space-y-6">
        <div className="flex items-baseline justify-between">
          <h3 className="text-2xl font-extrabold font-headline text-primary tracking-tight">Budget Thresholds</h3>
          <button className="text-sm font-bold text-primary hover:underline">Adjust Limits</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BUDGET_THRESHOLDS.map(b => (
            <BudgetCard key={b.category} budget={b} />
          ))}
        </div>
      </section>

      {/* Alerts */}
      <section className="bg-surface-container-low rounded-[2rem] overflow-hidden">
        <div className="p-8 border-b border-black/5">
          <h3 className="text-lg font-extrabold font-headline text-primary">Intelligent Alerts</h3>
        </div>
        <div className="divide-y divide-black/5">
          <AlertItem 
            icon="warning" 
            color="bg-tertiary-container/10 text-tertiary" 
            title="Subscription Spike" 
            desc="We noticed three recurring payments from 'CloudSaaS' increased by 15% this month."
            action="Review Transactions"
          />
          <AlertItem 
            icon="auto_awesome" 
            color="bg-secondary-container/10 text-secondary" 
            title="Savings Opportunity" 
            desc="Moving ₹2,000 to your 'High-Yield Ledger' could earn you an extra ₹12 this month."
            action="Execute Transfer"
          />
        </div>
      </section>
    </div>
  );
}

function LegendItem({ color, label }: { color: string, label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-3 h-3 rounded-full ${color}`} />
      <span className="text-xs font-medium text-on-surface">{label}</span>
    </div>
  );
}

function BudgetCard({ budget }: { budget: BudgetThreshold, key?: string }) {
  const progress = (budget.spent / budget.limit) * 100;
  const isNearLimit = budget.status === 'near-limit';
  
  return (
    <div className="bg-surface-container-lowest p-6 rounded-3xl shadow-sm space-y-4">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
            <span className="material-symbols-outlined">{budget.icon}</span>
          </div>
          <div>
            <p className="text-sm font-bold text-on-surface font-headline">{budget.category}</p>
            <p className="text-[10px] text-on-surface-variant font-medium">{budget.label}</p>
          </div>
        </div>
        <p className="text-xs font-bold text-on-surface">{formatCurrency(budget.spent)} / {formatCurrency(budget.limit)}</p>
      </div>
      <div className="h-2 bg-surface-container rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          className={`h-full rounded-full ${isNearLimit ? 'bg-tertiary' : budget.status === 'optimized' ? 'bg-secondary' : 'bg-primary-container'}`} 
        />
      </div>
      <div className="flex justify-between text-[9px] font-bold uppercase tracking-wider">
        <span className={isNearLimit ? 'text-tertiary' : 'text-on-surface-variant'}>{Math.round(progress)}% Utilized</span>
        <span className={isNearLimit ? 'text-tertiary' : 'text-primary'}>{formatCurrency(budget.limit - budget.spent)} Remaining</span>
      </div>
    </div>
  );
}

function AlertItem({ icon, color, title, desc, action }: { icon: string, color: string, title: string, desc: string, action: string }) {
  return (
    <div className="p-6 flex gap-4 hover:bg-black/5 transition-colors">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
        <span className="material-symbols-outlined">{icon}</span>
      </div>
      <div>
        <p className="font-bold text-on-surface">{title}</p>
        <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">{desc}</p>
        <button className="mt-3 text-xs font-bold text-primary flex items-center gap-1">
          {action} <span className="material-symbols-outlined text-xs">chevron_right</span>
        </button>
      </div>
    </div>
  );
}

function Settings({ 
  categories, 
  onAddCategory, 
  user, 
  onLogin, 
  onLogout, 
  onBackup, 
  onRestore,
  onEraseData,
  isSyncing 
}: { 
  categories: Category[], 
  onAddCategory: (cat: Category) => void,
  user: User | null,
  onLogin: () => void,
  onLogout: () => void,
  onBackup: () => void,
  onRestore: () => void,
  onEraseData: () => void,
  isSyncing: boolean
}) {
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState(AVAILABLE_ICONS[0]);
  const [newCategoryColor, setNewCategoryColor] = useState(AVAILABLE_COLORS[0].class);

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    const newCat: Category = {
      id: Math.random().toString(),
      name: newCategoryName,
      icon: newCategoryIcon,
      color: newCategoryColor
    };
    onAddCategory(newCat);
    setIsAddingCategory(false);
    setNewCategoryName('');
  };
  return (
    <div className="space-y-8 pb-24">
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-[0.2em]">System Control</p>
        <h1 className="text-4xl font-extrabold text-primary font-headline tracking-tight">Settings</h1>
      </div>

      {/* Profile Management */}
      <section className="bg-surface-container-lowest p-8 rounded-[2.5rem] shadow-sm space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-headline font-bold text-xl text-primary">Profile Management</h3>
            <p className="text-xs text-on-surface-variant mt-1">Secure your data with Google Cloud Backup.</p>
          </div>
          {user && (
            <button className="text-primary" onClick={onLogout}>
              <span className="material-symbols-outlined">logout</span>
            </button>
          )}
        </div>

        {user ? (
          <div className="flex items-center justify-between p-4 bg-surface-container-low rounded-2xl">
            <div className="flex items-center gap-4">
              <img 
                src={user.photoURL || `https://picsum.photos/seed/${user.uid}/100/100`} 
                alt="Profile" 
                className="w-12 h-12 rounded-full object-cover border-2 border-primary/10"
                referrerPolicy="no-referrer"
              />
              <div>
                <p className="font-bold text-primary text-sm">{user.displayName || 'User'}</p>
                <p className="text-[10px] text-on-surface-variant">{user.email}</p>
              </div>
            </div>
            <button className="text-primary text-[10px] font-bold px-4 py-2 bg-primary/5 rounded-full border border-primary/10">Active</button>
          </div>
        ) : (
          <button 
            onClick={onLogin}
            className="w-full flex items-center justify-center gap-3 p-6 bg-primary text-white rounded-2xl shadow-lg hover:bg-primary/90 transition-all active:scale-95"
          >
            <span className="material-symbols-outlined">login</span>
            <span className="font-bold">Login with Google</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 bg-surface-container-low rounded-2xl">
            <p className="text-[8px] uppercase tracking-widest text-on-surface-variant font-bold mb-1">Currency</p>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-sm">payments</span>
              <span className="font-bold text-primary text-sm">INR (₹)</span>
            </div>
          </div>
          <div className="p-4 bg-surface-container-low rounded-2xl">
            <p className="text-[8px] uppercase tracking-widest text-on-surface-variant font-bold mb-1">Region</p>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-sm">public</span>
              <span className="font-bold text-primary text-sm">India</span>
            </div>
          </div>
        </div>
      </section>

      {/* Category Management */}
      <section className="bg-surface-container-lowest p-8 rounded-[2.5rem] shadow-sm space-y-8">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-headline font-bold text-xl text-primary">Manage Classifications</h3>
            <p className="text-xs text-on-surface-variant mt-1">Customize your expense categories and icons.</p>
          </div>
          <button 
            onClick={() => setIsAddingCategory(true)}
            className="w-10 h-10 bg-primary text-white rounded-xl flex items-center justify-center shadow-md active:scale-90 transition-all"
          >
            <span className="material-symbols-outlined">add</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {categories.map(cat => (
            <div key={cat.id} className="flex items-center gap-3 p-3 bg-surface-container-low rounded-2xl">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${cat.color} text-white`}>
                <span className="material-symbols-outlined text-lg">{cat.icon}</span>
              </div>
              <span className="text-sm font-bold text-primary truncate">{cat.name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Backup & Security */}
      <section className="bg-surface-container-low p-8 rounded-3xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 p-2 rounded-xl">
            <span className="material-symbols-outlined text-primary">shield</span>
          </div>
          <h3 className="font-headline font-bold text-2xl text-primary">Backup & Security</h3>
        </div>

        <div className="bg-surface-container-lowest p-6 rounded-2xl border border-black/5 space-y-6">
          <div className="flex items-start justify-between">
            <div className="flex gap-4">
              <span className="material-symbols-outlined text-secondary" style={{ fontVariationSettings: "'FILL' 1" }}>cloud_done</span>
              <div>
                <h4 className="font-bold text-primary text-sm">Cloud Sync Status</h4>
                <p className="text-[10px] text-on-surface-variant mt-1">
                  {user ? 'Your data is ready to be backed up.' : 'Login to enable cloud backups.'}
                </p>
              </div>
            </div>
            <div className={`w-10 h-5 rounded-full relative transition-colors ${user ? 'bg-secondary' : 'bg-surface-container'}`}>
              <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${user ? 'right-1' : 'left-1'}`}></div>
            </div>
          </div>
          
          <div className="flex gap-3">
            <button 
              onClick={onBackup}
              disabled={isSyncing}
              className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-xs transition-all ${
                isSyncing ? 'bg-surface-container text-outline cursor-not-allowed' : 'bg-primary text-white shadow-md active:scale-95'
              }`}
            >
              <span className={`material-symbols-outlined text-sm ${isSyncing ? 'animate-spin' : ''}`}>
                {isSyncing ? 'sync' : 'cloud_upload'}
              </span>
              {isSyncing ? 'Syncing...' : 'Backup Now'}
            </button>
            <button 
              onClick={onRestore}
              disabled={!user || isSyncing}
              className={`flex-1 flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-xs transition-all ${
                !user || isSyncing ? 'bg-surface-container text-outline cursor-not-allowed' : 'bg-secondary text-white shadow-md active:scale-95'
              }`}
            >
              <span className="material-symbols-outlined text-sm">cloud_download</span>
              Restore
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <SettingsLink icon="fingerprint" label="Biometric Authentication" />
          <SettingsLink icon="key" label="Change Master Password" />
          <SettingsLink icon="delete_forever" label="Erase Local Data" danger onClick={onEraseData} />
        </div>
      </section>

      {/* Add Category Modal */}
      <AnimatePresence>
        {isAddingCategory && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 backdrop-blur-sm p-4"
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="w-full max-w-md bg-surface p-8 rounded-t-[3rem] shadow-2xl space-y-8"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-2xl font-extrabold font-headline text-primary tracking-tight">New Classification</h3>
                <button onClick={() => setIsAddingCategory(false)} className="p-2 rounded-full hover:bg-black/5">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Category Name</label>
                  <input 
                    type="text" 
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Site Visits"
                    className="w-full px-6 py-4 bg-surface-container-low border-none rounded-2xl focus:ring-2 focus:ring-primary/20 font-bold text-lg"
                  />
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Choose Icon</label>
                  <div className="grid grid-cols-6 gap-3 max-h-32 overflow-y-auto p-2 no-scrollbar bg-surface-container-low rounded-2xl">
                    {AVAILABLE_ICONS.map(icon => (
                      <button 
                        key={icon}
                        onClick={() => setNewCategoryIcon(icon)}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                          newCategoryIcon === icon ? 'bg-primary text-white shadow-lg scale-110' : 'text-on-surface-variant hover:bg-surface-container'
                        }`}
                      >
                        <span className="material-symbols-outlined text-xl">{icon}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">Theme Color</label>
                  <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                    {AVAILABLE_COLORS.map(color => (
                      <button 
                        key={color.class}
                        onClick={() => setNewCategoryColor(color.class)}
                        className={`w-10 h-10 rounded-full flex-shrink-0 transition-all border-4 ${
                          newCategoryColor === color.class ? 'border-primary scale-110' : 'border-transparent'
                        } ${color.class}`}
                        title={color.name}
                      />
                    ))}
                  </div>
                </div>

                <button 
                  onClick={handleAddCategory}
                  className="w-full py-5 bg-primary text-white rounded-[2rem] font-headline font-extrabold text-lg shadow-xl active:scale-95 transition-all"
                >
                  Create Category
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="text-center py-8">
        <p className="text-[10px] text-on-surface-variant/60 font-medium">Financial Precision App — v2.4.0</p>
        <p className="text-[8px] text-on-surface-variant/40 mt-1">Legally protected by end-to-end encryption protocols.</p>
      </div>
    </div>
  );
}

function Toggle({ label, active }: { label: string, active?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs font-medium">{label}</span>
      <div className={`w-8 h-4 rounded-full relative transition-colors ${active ? 'bg-secondary-container' : 'bg-white/20 border border-white/20'}`}>
        <div className={`absolute top-1 w-2 h-2 rounded-full transition-all ${active ? 'right-1 bg-on-secondary-container' : 'left-1 bg-white'}`}></div>
      </div>
    </div>
  );
}

function SettingsLink({ icon, label, danger, onClick }: { icon: string, label: string, danger?: boolean, onClick?: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-between p-4 bg-white rounded-2xl shadow-sm group hover:bg-primary transition-all duration-300 ${danger ? 'hover:bg-error' : ''}`}
    >
      <div className="flex items-center gap-4">
        <span className={`material-symbols-outlined group-hover:text-white ${danger ? 'text-error' : 'text-on-surface-variant'}`}>{icon}</span>
        <span className={`font-bold text-sm group-hover:text-white ${danger ? 'text-error' : 'text-primary'}`}>{label}</span>
      </div>
      <span className="material-symbols-outlined text-sm text-on-surface-variant group-hover:text-white">chevron_right</span>
    </button>
  );
}
