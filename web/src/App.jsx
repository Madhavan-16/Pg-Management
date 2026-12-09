import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import DashboardIcon from '@mui/icons-material/SpaceDashboardOutlined';
import BusinessIcon from '@mui/icons-material/ApartmentOutlined';
import BedIcon from '@mui/icons-material/BedOutlined';
import PeopleIcon from '@mui/icons-material/PeopleAltOutlined';
import ParkingIcon from '@mui/icons-material/LocalParkingOutlined';
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined';
import BoltIcon from '@mui/icons-material/BoltOutlined';
import ReportProblemIcon from '@mui/icons-material/ReportProblemOutlined';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import AssessmentIcon from '@mui/icons-material/AssessmentOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import HowToRegIcon from '@mui/icons-material/HowToRegOutlined';
import FolderSharedIcon from '@mui/icons-material/FolderSharedOutlined';
import { useAuth } from './auth/AuthContext';
import { BranchProvider } from './auth/BranchContext';
import { useApiQuery } from './api/hooks';
import Layout from './components/Layout';
import Login from './pages/Login';
import Signup from './pages/Signup';

const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Branches = lazy(() => import('./pages/admin/Branches'));
const Rooms = lazy(() => import('./pages/admin/Rooms'));
const Tenants = lazy(() => import('./pages/admin/Tenants'));
const Vehicles = lazy(() => import('./pages/admin/Vehicles'));
const Invoices = lazy(() => import('./pages/admin/Invoices'));
const Electricity = lazy(() => import('./pages/admin/Electricity'));
const Complaints = lazy(() => import('./pages/admin/Complaints'));
const Notices = lazy(() => import('./pages/admin/Notices'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const Staff = lazy(() => import('./pages/admin/Staff'));
const Applications = lazy(() => import('./pages/admin/Applications'));
const MyDocuments = lazy(() => import('./pages/tenant/MyDocuments'));
const TenantHome = lazy(() => import('./pages/tenant/TenantHome'));
const MyInvoices = lazy(() => import('./pages/tenant/MyInvoices'));
const MyComplaints = lazy(() => import('./pages/tenant/MyComplaints'));
const TenantNotices = lazy(() => import('./pages/tenant/TenantNotices'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));

function FullPageLoader() {
  return (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
      <CircularProgress />
    </Box>
  );
}

function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'tenant' ? '/portal' : '/admin'} replace />;
}

export default function App() {
  const { isAdmin, isStaff } = useAuth();
  const { data: pendingApplications } = useApiQuery('applications-count', '/applications/pending-count', {}, { enabled: isStaff, refetchInterval: 60_000 });

  const adminNav = [
    { path: '', label: 'Dashboard', icon: <DashboardIcon />, group: 'Overview' },
    { path: 'branches', label: 'Branches', icon: <BusinessIcon />, group: 'Property' },
    { path: 'rooms', label: 'Rooms & beds', icon: <BedIcon />, group: 'Property' },
    { path: 'applications', label: 'Applications', icon: <HowToRegIcon />, badge: pendingApplications?.pending, group: 'People' },
    { path: 'tenants', label: 'Tenants', icon: <PeopleIcon />, group: 'People' },
    { path: 'staff', label: 'Staff', icon: <BadgeIcon />, hidden: !isAdmin, group: 'People' },
    { path: 'invoices', label: 'Rent & payments', icon: <ReceiptIcon />, group: 'Billing' },
    { path: 'electricity', label: 'Electricity', icon: <BoltIcon />, group: 'Billing' },
    { path: 'vehicles', label: 'Parking', icon: <ParkingIcon />, group: 'Billing' },
    { path: 'complaints', label: 'Complaints', icon: <ReportProblemIcon />, group: 'Operations' },
    { path: 'notices', label: 'Notices', icon: <CampaignIcon />, group: 'Operations' },
    { path: 'reports', label: 'Reports', icon: <AssessmentIcon />, group: 'Operations' },
  ];

  const tenantNav = [
    { path: '', label: 'Home', icon: <HomeIcon /> },
    { path: 'invoices', label: 'My Payments', icon: <ReceiptIcon /> },
    { path: 'complaints', label: 'Complaints', icon: <ReportProblemIcon /> },
    { path: 'notices', label: 'Notices', icon: <CampaignIcon /> },
    { path: 'documents', label: 'My Documents', icon: <FolderSharedIcon /> },
  ];

  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/" element={<HomeRedirect />} />
        <Route
          path="/admin"
          element={
            <RequireRole roles={['admin', 'manager']}>
              <BranchProvider>
                <Layout navItems={adminNav} basePath="/admin" showBranchSelector />
              </BranchProvider>
            </RequireRole>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="branches" element={<Branches />} />
          <Route path="rooms" element={<Rooms />} />
          <Route path="applications" element={<Applications />} />
          <Route path="tenants" element={<Tenants />} />
          <Route path="vehicles" element={<Vehicles />} />
          <Route path="invoices" element={<Invoices />} />
          <Route path="electricity" element={<Electricity />} />
          <Route path="complaints" element={<Complaints />} />
          <Route path="notices" element={<Notices />} />
          <Route path="reports" element={<Reports />} />
          <Route path="staff" element={<RequireRole roles={['admin']}><Staff /></RequireRole>} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route
          path="/portal"
          element={
            <RequireRole roles={['tenant']}>
              <Layout navItems={tenantNav} basePath="/portal" />
            </RequireRole>
          }
        >
          <Route index element={<TenantHome />} />
          <Route path="invoices" element={<MyInvoices />} />
          <Route path="complaints" element={<MyComplaints />} />
          <Route path="notices" element={<TenantNotices />} />
          <Route path="documents" element={<MyDocuments />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
