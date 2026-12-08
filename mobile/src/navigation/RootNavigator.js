import { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { IconButton, Icon } from 'react-native-paper';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { Loading } from '../components/ui';
import { theme } from '../theme';
import LoginScreen from '../screens/LoginScreen';
import HomeScreen from '../screens/tenant/HomeScreen';
import PaymentsScreen from '../screens/tenant/PaymentsScreen';
import ComplaintsScreen from '../screens/ComplaintsScreen';
import NewComplaintScreen from '../screens/NewComplaintScreen';
import ComplaintDetailScreen from '../screens/ComplaintDetailScreen';
import NoticesScreen from '../screens/NoticesScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import InvoiceDetailScreen from '../screens/InvoiceDetailScreen';
import DashboardScreen from '../screens/admin/DashboardScreen';
import TenantsScreen from '../screens/admin/TenantsScreen';
import TenantDetailScreen from '../screens/admin/TenantDetailScreen';
import RentScreen from '../screens/admin/RentScreen';
import NewNoticeScreen from '../screens/admin/NewNoticeScreen';
import ApplicationsScreen from '../screens/admin/ApplicationsScreen';
import ApplicationDetailScreen from '../screens/admin/ApplicationDetailScreen';
import SignupScreen from '../screens/SignupScreen';
import DocumentsScreen from '../screens/tenant/DocumentsScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TENANT_TABS = [
  { name: 'Home', component: HomeScreen, icon: 'home-variant-outline', title: 'Home' },
  { name: 'Payments', component: PaymentsScreen, icon: 'receipt', title: 'My Payments' },
  { name: 'Complaints', component: ComplaintsScreen, icon: 'alert-circle-outline', title: 'Complaints' },
  { name: 'Notices', component: NoticesScreen, icon: 'bullhorn-outline', title: 'Notices' },
  { name: 'Profile', component: ProfileScreen, icon: 'account-circle-outline', title: 'Profile' },
];

const ADMIN_TABS = [
  { name: 'Dashboard', component: DashboardScreen, icon: 'view-dashboard-outline', title: 'Dashboard' },
  { name: 'Tenants', component: TenantsScreen, icon: 'account-group-outline', title: 'Tenants' },
  { name: 'Rent', component: RentScreen, icon: 'cash-multiple', title: 'Rent' },
  { name: 'Complaints', component: ComplaintsScreen, icon: 'alert-circle-outline', title: 'Complaints' },
  { name: 'Notices', component: NoticesScreen, icon: 'bullhorn-outline', title: 'Notices' },
  { name: 'Profile', component: ProfileScreen, icon: 'account-circle-outline', title: 'Profile' },
];

function MainTabs({ navigation }) {
  const { isStaff } = useAuth();
  const tabs = isStaff ? ADMIN_TABS : TENANT_TABS;
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: '#9ca3af',
        headerTitleStyle: { fontWeight: '700' },
        headerRight: () => <IconButton icon="bell-outline" onPress={() => navigation.navigate('Notifications')} />,
      }}
    >
      {tabs.map((tab) => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={{ title: tab.title, tabBarIcon: ({ color, size }) => <Icon source={tab.icon} color={color} size={size} /> }}
        />
      ))}
    </Tab.Navigator>
  );
}

function usePushNavigation(navigationRef) {
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data || {};
      const nav = navigationRef.current;
      if (!nav?.isReady()) return;
      if (data.type === 'notice') nav.navigate('Main', { screen: 'Notices' });
      else if (data.type === 'complaint') nav.navigate('Main', { screen: 'Complaints' });
      else if (data.type === 'application' && data.application_id) nav.navigate('ApplicationDetail', { id: data.application_id });
      else if (data.type === 'invoice' || data.type === 'payment' || data.type === 'application') nav.navigate('Notifications');
    });
    return () => sub.remove();
  }, [navigationRef]);
}

export default function RootNavigator({ navigationRef }) {
  const { user, booting, isStaff } = useAuth();
  usePushNavigation(navigationRef);
  if (booting) return <Loading />;

  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: { fontWeight: '700' }, headerBackButtonDisplayMode: 'minimal' }}>
      {!user ? (
        <>
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Signup" component={SignupScreen} options={{ title: 'Tenant registration' }} />
        </>
      ) : (
        <>
          <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen name="InvoiceDetail" component={InvoiceDetailScreen} options={{ title: 'Invoice' }} />
          <Stack.Screen name="ComplaintDetail" component={ComplaintDetailScreen} options={{ title: 'Complaint' }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} />
          {isStaff ? (
            <>
              <Stack.Screen name="TenantDetail" component={TenantDetailScreen} options={{ title: 'Tenant' }} />
              <Stack.Screen name="NewNotice" component={NewNoticeScreen} options={{ title: 'Publish notice', presentation: 'modal' }} />
              <Stack.Screen name="Applications" component={ApplicationsScreen} options={{ title: 'Tenant applications' }} />
              <Stack.Screen name="ApplicationDetail" component={ApplicationDetailScreen} options={{ title: 'Application' }} />
            </>
          ) : (
            <>
              <Stack.Screen name="NewComplaint" component={NewComplaintScreen} options={{ title: 'New complaint', presentation: 'modal' }} />
              <Stack.Screen name="Documents" component={DocumentsScreen} options={{ title: 'My documents' }} />
            </>
          )}
        </>
      )}
    </Stack.Navigator>
  );
}
