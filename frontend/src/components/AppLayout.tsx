import { useState } from 'react';
import { Avatar, Button, Drawer, Dropdown, Grid, Layout, Menu, Tag } from 'antd';
import {
  DashboardOutlined, HomeOutlined, LogoutOutlined, MenuOutlined, TeamOutlined, ToolOutlined, UserOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { label } from './Tags';
import styles from './AppLayout.module.css';

const { Header, Sider, Content } = Layout;

export function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isAdmin = hasRole('CORPORATE_ADMIN', 'COMPANY_ADMIN');

  const items = [
    { key: '/', icon: <DashboardOutlined />, label: 'Dashboard' },
    { key: '/work-orders', icon: <ToolOutlined />, label: isAdmin ? 'Work orders' : 'My work orders' },
    ...(isAdmin
      ? [
          { key: '/customers', icon: <TeamOutlined />, label: 'Customers' },
          { key: '/properties', icon: <HomeOutlined />, label: 'Properties' },
        ]
      : []),
  ];
  const selected = items
    .map((i) => i.key)
    .filter((k) => (k === '/' ? location.pathname === '/' : location.pathname.startsWith(k)))
    .slice(-1);

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={selected}
      items={items}
      onClick={({ key }) => {
        navigate(key);
        setDrawerOpen(false);
      }}
    />
  );
  const brand = (
    <div className={styles.brand}>
      <ToolOutlined /> WorkOps
    </div>
  );

  return (
    <Layout className={styles.layout}>
      {isMobile ? (
        <Drawer
          placement="left"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          size={240}
          styles={{ body: { padding: 0, background: '#001529' }, header: { display: 'none' } }}
        >
          {brand}
          {menu}
        </Drawer>
      ) : (
        <Sider width={232} breakpoint="lg">
          {brand}
          {menu}
        </Sider>
      )}
      <Layout>
        <Header className={styles.header}>
          <div className={styles.headerLeft}>
            {isMobile && <Button type="text" icon={<MenuOutlined />} aria-label="Open menu" onClick={() => setDrawerOpen(true)} />}
            {user?.company ? <Tag color="blue">{user.company.name}</Tag> : <Tag color="gold">All companies</Tag>}
          </div>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [{ key: 'logout', icon: <LogoutOutlined />, label: 'Sign out' }],
              onClick: async () => {
                await logout();
                navigate('/login', { replace: true });
              },
            }}
          >
            <Button type="text" className={styles.userInfo} aria-label="Account menu" style={{ height: 'auto' }}>
              <Avatar icon={<UserOutlined />} />
              <span className={styles.userText}>
                <span className={styles.userName}>{user?.fullName}</span>
                <span className={styles.userMeta}>{user ? label(user.role) : ''}</span>
              </span>
            </Button>
          </Dropdown>
        </Header>
        <Content className={styles.content}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
