import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<Suspense fallback={<div className="p-6 text-white">Загрузка…</div>}><App /></Suspense>);
