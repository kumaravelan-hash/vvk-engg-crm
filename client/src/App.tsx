import React from 'react';
import { Route, Switch, Redirect } from 'wouter';
import { useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import Login from './pages/Login';
import PaymentEntryPage from './pages/PaymentEntryPage';
import PendingPaymentsPage from './pages/PendingPaymentsPage';
import OverduePaymentsPage from './pages/OverduePaymentsPage';
import BudgetPlanningPage from './pages/BudgetPlanningPage';
import UsersPage from './pages/UsersPage';
import AddUserPage from './pages/AddUserPage';
import RoleManagement from './pages/RoleManagement';
import VendorManagementPage from './pages/VendorManagementPage';

function ProtectedRoute({
  component: Component,
  permission,
}: {
  component: React.ComponentType;
  permission?: string;
}) {
  const { user, isLoading, hasPermission } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-400 font-medium">
        Loading VVK Engineering Portal...
      </div>
    );
  }

  if (!user) {
    return <Redirect to="/login" />;
  }

  if (permission && !hasPermission(permission)) {
    return <Redirect to="/payments" />;
  }

  return (
    <Layout>
      <Component />
    </Layout>
  );
}

export default function App() {
  const { user } = useAuth();

  return (
    <Switch>
      <Route path="/login">
        {user ? <Redirect to="/payments" /> : <Login />}
      </Route>

      <Route path="/">
        <Redirect to="/payments" />
      </Route>

      <Route path="/payments">
        <ProtectedRoute component={PaymentEntryPage} />
      </Route>

      <Route path="/pending-payments">
        <ProtectedRoute component={PendingPaymentsPage} />
      </Route>

      <Route path="/overdue-payments">
        <ProtectedRoute component={OverduePaymentsPage} />
      </Route>

      <Route path="/budget">
        <ProtectedRoute component={BudgetPlanningPage} />
      </Route>

      <Route path="/users">
        <ProtectedRoute component={UsersPage} permission="users.view" />
      </Route>

      <Route path="/add-user">
        <ProtectedRoute component={AddUserPage} permission="users.create" />
      </Route>

      <Route path="/roles">
        <ProtectedRoute component={RoleManagement} permission="roles.view" />
      </Route>

      <Route path="/vendors">
        <ProtectedRoute component={VendorManagementPage} />
      </Route>

      {/* Fallback */}
      <Route>
        <Redirect to="/payments" />
      </Route>
    </Switch>
  );
}
