import React, { useState } from 'react';
import { Transaction, BudgetThreshold, Category } from './types';

// Sample Data
export const INITIAL_CATEGORIES: Category[] = [
  { id: '1', name: 'General', icon: 'category', color: 'bg-primary' },
  { id: '2', name: 'Supplies', icon: 'inventory_2', color: 'bg-secondary' },
  { id: '3', name: 'Dining', icon: 'restaurant', color: 'bg-tertiary' },
  { id: '4', name: 'Software', icon: 'terminal', color: 'bg-primary-container' },
  { id: '5', name: 'Income', icon: 'payments', color: 'bg-secondary-container' },
  { id: '6', name: 'Travel', icon: 'flight', color: 'bg-tertiary-container' },
];

export const AVAILABLE_ICONS = [
  'category', 'inventory_2', 'restaurant', 'terminal', 'payments', 'flight',
  'shopping_basket', 'home_work', 'nightlife', 'category', 'work', 'commute',
  'health_and_safety', 'school', 'fitness_center', 'movie', 'pets', 'eco',
  'subscriptions', 'receipt_long', 'account_balance', 'savings', 'credit_card',
  'local_gas_station', 'medical_services', 'sports_esports', 'vape_free', 'redeem'
];

export const AVAILABLE_COLORS = [
  { name: 'Primary', class: 'bg-primary' },
  { name: 'Secondary', class: 'bg-secondary' },
  { name: 'Tertiary', class: 'bg-tertiary' },
  { name: 'Primary Container', class: 'bg-primary-container' },
  { name: 'Secondary Container', class: 'bg-secondary-container' },
  { name: 'Tertiary Container', class: 'bg-tertiary-container' },
  { name: 'Error', class: 'bg-error' },
  { name: 'Outline', class: 'bg-outline' },
];

export const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: '1',
    title: 'Grocery Shopping',
    description: 'Weekly essentials',
    amount: 2400.00,
    type: 'expense',
    category: 'General',
    date: '2026-03-22',
    time: '02:45 PM'
  },
  {
    id: '2',
    title: 'Monthly Salary',
    description: 'Full-time work',
    amount: 8500.00,
    type: 'income',
    category: 'Income',
    date: '2026-03-22',
    time: '11:20 AM'
  },
  {
    id: '3',
    title: 'High-Res Plotting',
    description: 'Materials & Supplies',
    amount: 185.20,
    type: 'expense',
    category: 'Supplies',
    date: '2026-03-21',
    time: '04:12 PM'
  },
  {
    id: '4',
    title: 'Business Luncheon',
    description: 'Client Relationship',
    amount: 64.50,
    type: 'expense',
    category: 'Dining',
    date: '2026-03-21',
    time: '01:30 PM'
  },
  {
    id: '5',
    title: 'SaaS Subscription',
    description: 'AutoCAD Annual Renewal',
    amount: 1200.00,
    type: 'expense',
    category: 'Software',
    date: '2026-02-15',
    time: '09:00 AM'
  },
  {
    id: '6',
    title: 'Site Visit',
    description: 'Travel to project site',
    amount: 450.00,
    type: 'expense',
    category: 'Travel',
    date: '2026-02-10',
    time: '10:30 AM'
  },
  {
    id: '7',
    title: 'Project Milestone',
    description: 'Phase 1 Completion',
    amount: 5000.00,
    type: 'income',
    category: 'Income',
    date: '2026-01-20',
    time: '03:00 PM'
  },
  {
    id: '8',
    title: 'Office Rent',
    description: 'Studio Space',
    amount: 3500.00,
    type: 'expense',
    category: 'General',
    date: '2025-12-01',
    time: '08:00 AM'
  }
];

export const BUDGET_THRESHOLDS: BudgetThreshold[] = [
  {
    category: 'Lifestyle & Dining',
    spent: 1200,
    limit: 1500,
    label: 'Renewed every 1st',
    status: 'steady',
    icon: 'shopping_cart'
  },
  {
    category: 'Housing & Utilities',
    spent: 3100,
    limit: 3200,
    label: 'Auto-payments active',
    status: 'near-limit',
    icon: 'home'
  },
  {
    category: 'Transportation',
    spent: 2400,
    limit: 6000,
    label: 'Lower than average',
    status: 'optimized',
    icon: 'commute'
  },
  {
    category: 'Health & Wellness',
    spent: 450,
    limit: 800,
    label: 'Health plan included',
    status: 'steady',
    icon: 'health_and_safety'
  }
];

export const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2
  }).format(amount);
};
