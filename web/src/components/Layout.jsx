import { Fragment, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Chip,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import MenuIcon from '@mui/icons-material/Menu';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import { useAuth } from '../auth/AuthContext';
import { useBranch } from '../auth/BranchContext';
import { useApiQuery } from '../api/hooks';
import { labelize } from '../utils/format';
import { layout } from '../theme';

const DRAWER_WIDTH = layout.drawerWidth;

function groupedNav(items) {
  const groups = [];
  const index = new Map();
  for (const item of items.filter((i) => !i.hidden)) {
    const key = item.group || '';
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push({ label: key, items: [] });
    }
    groups[index.get(key)].items.push(item);
  }
  return groups;
}

export default function Layout({ navItems, basePath, showBranchSelector = false }) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const { user, logout } = useAuth();
  const { branchId, setBranchId, branches } = useBranch();
  const navigate = useNavigate();
  const { data: unread } = useApiQuery('notifications-count', '/notifications/unread-count', {}, { refetchInterval: 60_000 });

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ gap: 1.5 }}>
        <Avatar variant="rounded" sx={{ bgcolor: 'primary.main' }}>
          <HomeWorkIcon />
        </Avatar>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            PG Manager
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {user?.role === 'tenant' ? 'Tenant Portal' : 'Admin Console'}
          </Typography>
        </Box>
      </Toolbar>
      <Divider />
      <List sx={{ px: 1.5, py: 1, flex: 1 }}>
        {groupedNav(navItems).map((section) => (
          <Fragment key={section.label || 'main'}>
            {section.label && <ListSubheader disableSticky>{section.label}</ListSubheader>}
            {section.items.map((item) => (
              <ListItemButton
                key={item.path || '_home'}
                component={NavLink}
                to={item.path ? `${basePath}/${item.path}` : basePath}
                end={!item.path}
                onClick={() => setMobileOpen(false)}
                sx={{
                  borderRadius: 2,
                  mb: 0.5,
                  '&.active': { bgcolor: 'primary.main', color: '#fff', '& .MuiListItemIcon-root': { color: '#fff' } },
                }}
              >
                <ListItemIcon sx={{ minWidth: 38 }}>{item.icon}</ListItemIcon>
                <ListItemText primary={item.label} slotProps={{ primary: { fontSize: 14, fontWeight: 500 } }} />
                {item.badge > 0 && <Chip size="small" color="error" label={item.badge} sx={{ height: 20, fontSize: 12 }} />}
              </ListItemButton>
            ))}
          </Fragment>
        ))}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{ borderBottom: 1, borderColor: 'divider', width: { md: `calc(100% - ${DRAWER_WIDTH}px)` }, ml: { md: `${DRAWER_WIDTH}px` } }}
      >
        <Toolbar sx={{ gap: 1 }}>
          {!isDesktop && (
            <IconButton edge="start" onClick={() => setMobileOpen(true)}>
              <MenuIcon />
            </IconButton>
          )}
          {showBranchSelector && branches.length > 0 && (
            <TextField
              select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              sx={{ width: { xs: 170, sm: 240 } }}
              slotProps={{ select: { native: true } }}
            >
              {branches.length > 1 && <option value="">All branches</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </TextField>
          )}
          <Box sx={{ flex: 1 }} />
          <Tooltip title="Notifications">
            <IconButton onClick={() => navigate(`${basePath}/notifications`)}>
              <Badge badgeContent={unread?.unread || 0} color="error">
                <NotificationsOutlinedIcon />
              </Badge>
            </IconButton>
          </Tooltip>
          <IconButton onClick={(e) => setAnchorEl(e.currentTarget)}>
            <Avatar sx={{ width: 34, height: 34, bgcolor: 'secondary.main', fontSize: 15 }}>
              {user?.full_name?.[0]?.toUpperCase()}
            </Avatar>
          </IconButton>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="subtitle2">{user?.full_name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {labelize(user?.role)} {user?.branch_name ? `· ${user.branch_name}` : ''}
              </Typography>
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                setAnchorEl(null);
                navigate(`${basePath}/profile`);
              }}
            >
              My profile
            </MenuItem>
            <MenuItem
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              Sign out
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant={isDesktop ? 'permanent' : 'temporary'}
          open={isDesktop || mobileOpen}
          onClose={() => setMobileOpen(false)}
          sx={{ '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box', borderRight: 1, borderColor: 'divider' } }}
        >
          {drawer}
        </Drawer>
      </Box>

      <Box component="main" sx={{ flexGrow: 1, p: { xs: 2, md: 3 }, width: { md: `calc(100% - ${DRAWER_WIDTH}px)` } }}>
        <Toolbar />
        <Box sx={{ maxWidth: layout.contentMaxWidth, mx: 'auto', width: '100%' }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
