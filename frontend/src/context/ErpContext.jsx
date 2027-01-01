import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_AMC_CONTRACTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CUSTOMERS,
  INITIAL_DISPATCHES,
  INITIAL_EXPENSES,
  INITIAL_INVOICES,
  INITIAL_JOBS,
  INITIAL_MATERIAL_RECEIPTS,
  INITIAL_MATERIAL_REQUESTS,
  INITIAL_MATERIALS,
  INITIAL_MONTHLY_HISTORY,
  INITIAL_PAYMENTS,
  INITIAL_PROCUREMENT_NOTIFICATIONS,
  INITIAL_PROCUREMENT_ORDERS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_QUOTATIONS,
  INITIAL_ROLES,
  INITIAL_SERVICE_LOGS,
  INITIAL_SITE_LOGS,
  INITIAL_STOCK_TRANSACTIONS,
  INITIAL_SUPPLIERS,
  INITIAL_TOOLING,
  INITIAL_TOOLING_LOGS,
  INITIAL_USERS,
  INITIAL_VENDORS
} from '../data/seedData';
import { COMPANY_INFO, computeGstSplit, isJobDelayed, isValidEmail, isValidPhone10, nextCode, todayISO } from '../utils/formatters';
import { api, getAuthToken, setAuthToken } from '../utils/api';
import { hashLocalPassword, normalizeLocalUsers, verifyLocalPassword } from '../utils/auth';

const ErpContext = createContext(null);

export function getQuotationGross(qtn) {
  if (Array.isArray(qtn?.items) && qtn.items.length > 0) {
    return qtn.items.reduce(
      (sum, it) =>
        sum + Number(it.qty || 0) * (Number(it.supplyRate || 0) + Number(it.instaRate || 0) || Number(it.rate || 0)),
      0
    );
  }
  return Number(qtn?.quantity || 0) * Number(qtn?.rate || 0);
}

export function getInvoiceTaxable(inv) {
  if (Array.isArray(inv?.items) && inv.items.length > 0) {
    return inv.items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0);
  }
  return Number(inv?.quantity || 0) * Number(inv?.rate || 0);
}

const STORAGE_KEY = 'ab_enterprise_erp_v1';
const AUTH_SESSION_KEY = 'ab_enterprise_auth_session_v1';
const VALID_PAGES = new Set([
  'dashboard',
  'customers',
  'quotations',
  'jobs',
  'production',
  'machines',
  'material_requests',
  'dispatch',
  'materials',
  'tooling',
  'procurement',
  'suppliers',
  'billing',
  'expenses',
  'reports',
  'users'
]);

function getHashPage() {
  try {
    const clean = window.location.hash.replace(/^#\/?/, '').trim();
    return VALID_PAGES.has(clean) ? clean : 'dashboard';
  } catch {
    return 'dashboard';
  }
}

function loadLocalSnapshot() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadAuthSession() {
  try {
    const raw = window.sessionStorage.getItem(AUTH_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveAuthSession(user) {
  try {
    if (!user) {
      window.sessionStorage.removeItem(AUTH_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(
        AUTH_SESSION_KEY,
        JSON.stringify({
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          roleId: user.roleId,
          phone: user.phone || '',
          shift: user.shift || 'General',
          status: user.status || 'Active'
        })
      );
    }
  } catch {
    // ignore storage errors
  }
}

function upsertById(list, item, prepend = false) {
  if (!item?.id) return list;
  const exists = list.some((x) => x.id === item.id);
  if (exists) {
    return list.map((x) => (x.id === item.id ? item : x));
  }
  return prepend ? [item, ...list] : [...list, item];
}

export function ErpProvider({ children }) {
  const savedLocal = useMemo(() => loadLocalSnapshot(), []);
  const initialUsers = useMemo(() => {
    const normalized = normalizeLocalUsers(savedLocal?.users);
    return normalized.length ? normalized : INITIAL_USERS;
  }, [savedLocal]);
  const savedSession = useMemo(() => loadAuthSession(), []);
  const restoredUser = useMemo(() => {
    if (!savedSession?.id || savedSession.status === 'Inactive') return null;
    const localMatch = initialUsers.find((u) => u.id === savedSession.id);
    if (localMatch) {
      return localMatch.status === 'Active' ? localMatch : null;
    }
    return savedSession.roleId ? savedSession : null;
  }, [savedSession, initialUsers]);

  const [activePage, setActivePageState] = useState(() => getHashPage());
  const setActivePage = useCallback((page) => {
    const next = VALID_PAGES.has(page) ? page : 'dashboard';
    setActivePageState(next);
    try {
      if (window.location.hash !== `#${next}`) {
        window.location.hash = `#${next}`;
      }
    } catch {
      // ignore hash errors
    }
  }, []);

  useEffect(() => {
    try {
      if (!window.location.hash) {
        window.history.replaceState(null, '', '#dashboard');
      }
    } catch {
      // ignore history errors
    }
    const onHashChange = () => {
      setActivePageState(getHashPage());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [selectedGlobalEntity, setSelectedGlobalEntity] = useState(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [backendChecking, setBackendChecking] = useState(true);
  const [backendError, setBackendError] = useState('');

  const [roles, setRoles] = useState(savedLocal?.roles?.length ? savedLocal.roles : INITIAL_ROLES);
  const [users, setUsers] = useState(initialUsers);
  const [currentUser, setCurrentUser] = useState(restoredUser);
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(restoredUser));

  const [customers, setCustomers] = useState(savedLocal?.customers || INITIAL_CUSTOMERS);
  const [suppliers, setSuppliers] = useState(savedLocal?.suppliers || INITIAL_SUPPLIERS);
  const [amcContracts, setAmcContracts] = useState(savedLocal?.amcContracts || INITIAL_AMC_CONTRACTS);
  const [serviceLogs, setServiceLogs] = useState(savedLocal?.serviceLogs || INITIAL_SERVICE_LOGS);
  const [serviceInvoices, setServiceInvoices] = useState(savedLocal?.serviceInvoices || []);
  const [materials, setMaterials] = useState(savedLocal?.materials || INITIAL_MATERIALS);
  const [stockTransactions, setStockTransactions] = useState(savedLocal?.stockTransactions || INITIAL_STOCK_TRANSACTIONS);
  const [tooling, setTooling] = useState(savedLocal?.tooling || INITIAL_TOOLING);
  const [toolingLogs, setToolingLogs] = useState(savedLocal?.toolingLogs || INITIAL_TOOLING_LOGS);
  const [jobs, setJobs] = useState(savedLocal?.jobs || INITIAL_JOBS);
  const [productionEntries, setProductionEntries] = useState(savedLocal?.productionEntries || INITIAL_SITE_LOGS);
  const [quotations, setQuotations] = useState(savedLocal?.quotations || INITIAL_QUOTATIONS);
  const [invoices, setInvoices] = useState(savedLocal?.invoices || INITIAL_INVOICES);
  const [payments, setPayments] = useState(savedLocal?.payments || INITIAL_PAYMENTS);
  const [expenses, setExpenses] = useState(savedLocal?.expenses || INITIAL_EXPENSES);
  const [cashExpenses, setCashExpenses] = useState(savedLocal?.cashExpenses || []);
  const [purchaseOrders, setPurchaseOrders] = useState(savedLocal?.purchaseOrders || INITIAL_PURCHASE_ORDERS);
  const [supplierInvoices, setSupplierInvoices] = useState(savedLocal?.supplierInvoices || []);
  const [dispatches, setDispatches] = useState(savedLocal?.dispatches || INITIAL_DISPATCHES);
  const [ewayBills, setEwayBills] = useState(savedLocal?.ewayBills || []);
  const [materialRequests, setMaterialRequests] = useState(savedLocal?.materialRequests || INITIAL_MATERIAL_REQUESTS);
  const [vendors, setVendors] = useState(savedLocal?.vendors || INITIAL_VENDORS);
  const [procurementOrders, setProcurementOrders] = useState(
    savedLocal?.procurementOrders || INITIAL_PROCUREMENT_ORDERS
  );
  const [materialReceipts, setMaterialReceipts] = useState(savedLocal?.materialReceipts || INITIAL_MATERIAL_RECEIPTS);
  const [procurementNotifications, setProcurementNotifications] = useState(
    savedLocal?.procurementNotifications || INITIAL_PROCUREMENT_NOTIFICATIONS
  );
  const [whatsappConfig, setWhatsappConfig] = useState(null);
  const [whatsappMessages, setWhatsappMessages] = useState([]);
  const [auditLogs, setAuditLogs] = useState(savedLocal?.auditLogs || INITIAL_AUDIT_LOGS);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyBootstrap = useCallback((data) => {
    if (!data) return;
    if (Array.isArray(data.roles) && data.roles.length > 0) setRoles(data.roles);
    if (Array.isArray(data.users) && data.users.length > 0) {
      setUsers(data.users);
      setCurrentUser((prev) => (prev ? data.users.find((u) => u.id === prev.id) || prev : null));
    }
    setCustomers(data.customers || []);
    setSuppliers(data.suppliers || []);
    setAmcContracts(data.amcContracts || []);
    setServiceLogs(data.serviceLogs || []);
    setServiceInvoices(data.serviceInvoices || []);
    setMaterials(data.materials || []);
    setStockTransactions(data.stockTransactions || []);
    setTooling(data.tooling || []);
    setToolingLogs(data.toolingLogs || []);
    setQuotations(data.quotations || []);
    setJobs(data.jobs || []);
    setProductionEntries(data.productionEntries || []);
    setInvoices(data.invoices || []);
    setPayments(data.payments || []);
    setExpenses(data.expenses || []);
    setCashExpenses(data.cashExpenses || []);
    setPurchaseOrders(data.purchaseOrders || []);
    setSupplierInvoices(data.supplierInvoices || []);
    setDispatches(data.dispatches || []);
    setEwayBills(data.ewayBills || []);
    setMaterialRequests(data.materialRequests || []);
    setVendors(data.vendors || []);
    setProcurementOrders(data.procurementOrders || []);
    setMaterialReceipts(data.materialReceipts || []);
    setProcurementNotifications(data.procurementNotifications || []);
    setWhatsappConfig(data.whatsappConfig || null);
    setWhatsappMessages(data.whatsappMessages || []);
    setAuditLogs(data.auditLogs || []);
  }, []);

  const refreshFromBackend = useCallback(
    async ({ silent = false } = {}) => {
      setBackendChecking(true);
      try {
        const data = await api.get('/bootstrap', 20000);
        applyBootstrap(data);
        setBackendConnected(true);
        setBackendError('');
        if (!silent) {
          addToast('Synced latest records from PostgreSQL', 'success');
        }
        return true;
      } catch (err) {
        setBackendConnected(false);
        setBackendError(err?.message || 'Unable to reach PostgreSQL API server');
        if (!silent) {
          addToast(err?.message || 'Could not reach backend server', 'error');
        }
        return false;
      } finally {
        setBackendChecking(false);
      }
    },
    [applyBootstrap, addToast]
  );

  useEffect(() => {
    let mounted = true;
    setBackendChecking(true);
    const hasToken = Boolean(getAuthToken());
    if (restoredUser && hasToken) {
      api
        .get('/bootstrap', 20000)
        .then((data) => {
          if (!mounted) return;
          applyBootstrap(data);
          setBackendConnected(true);
          setBackendError('');
          const matched = (data?.users || []).find(
            (u) => u.id === restoredUser.id && u.status === 'Active'
          );
          if (!matched) {
            setAuthToken(null);
            saveAuthSession(null);
            setCurrentUser(null);
            setIsAuthenticated(false);
          } else {
            setCurrentUser(matched);
            saveAuthSession(matched);
          }
        })
        .catch((err) => {
          if (!mounted) return;
          if (err?.isHttpError && (err.status === 401 || err.status === 403)) {
            setAuthToken(null);
            saveAuthSession(null);
            setCurrentUser(null);
            setIsAuthenticated(false);
            setBackendConnected(true);
            setBackendError('');
            return;
          }
          setBackendConnected(false);
          setBackendError(err?.message || 'Backend API unreachable');
        })
        .finally(() => {
          if (mounted) setBackendChecking(false);
        });
    } else {
      api
        .get('/health', 15000)
        .then(() => {
          if (!mounted) return;
          if (restoredUser && !hasToken) {
            saveAuthSession(null);
            setCurrentUser(null);
            setIsAuthenticated(false);
          }
          setBackendConnected(true);
          setBackendError('');
        })
        .catch((err) => {
          if (!mounted) return;
          setBackendConnected(false);
          setBackendError(err?.message || 'Backend API unreachable');
        })
        .finally(() => {
          if (mounted) setBackendChecking(false);
        });
    }
    return () => {
      mounted = false;
    };
  }, [restoredUser, applyBootstrap]);

  useEffect(() => {
    if (backendConnected || backendChecking) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          roles,
          users,
          customers,
          suppliers,
          amcContracts,
          serviceLogs,
          serviceInvoices,
          materials,
          stockTransactions,
          tooling,
          toolingLogs,
          jobs,
          productionEntries,
          quotations,
          invoices,
          payments,
          expenses,
          cashExpenses,
          purchaseOrders,
          supplierInvoices,
          dispatches,
          ewayBills,
          materialRequests,
          vendors,
          procurementOrders,
          materialReceipts,
          procurementNotifications,
          auditLogs
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    backendConnected,
    backendChecking,
    roles,
    users,
    customers,
    suppliers,
    amcContracts,
    serviceLogs,
    serviceInvoices,
    materials,
    stockTransactions,
    tooling,
    toolingLogs,
    jobs,
    productionEntries,
    quotations,
    invoices,
    payments,
    expenses,
    cashExpenses,
    purchaseOrders,
    supplierInvoices,
    dispatches,
    ewayBills,
    materialRequests,
    vendors,
    procurementOrders,
    materialReceipts,
    procurementNotifications,
    auditLogs
  ]);

  const currentRole = useMemo(
    () => (currentUser ? roles.find((r) => r.id === currentUser.roleId) || roles[0] : null),
    [roles, currentUser]
  );

  const actorPayload = useMemo(
    () => ({ id: currentUser?.id || '', user: currentUser?.name || 'Admin', role: currentRole?.name || 'Owner / Admin' }),
    [currentUser, currentRole]
  );

  const canAccess = (moduleId) => {
    if (!isAuthenticated || !currentRole) return false;
    return currentRole.permissions.includes(moduleId);
  };

  const logAudit = (module, action, details, actor = currentUser) => {
    const roleObj = roles.find((r) => r.id === actor?.roleId);
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const entry = {
      id: `AUD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      timestamp: `${todayISO()} ${hh}:${mm}`,
      user: actor?.name || 'System',
      role: roleObj?.name || 'Staff',
      module,
      action,
      details
    };
    setAuditLogs((prev) => [entry, ...prev]);
  };

  const syncError = (err, fallbackMsg) => {
    addToast(err?.message || fallbackMsg || 'Failed to save changes to database', 'error');
  };


  // Auth actions
  const loginWithCredentials = async (userIdInput, passwordInput) => {
    const cleanUserId = String(userIdInput || '').trim();
    const rawPassword = String(passwordInput || '');
    if (!cleanUserId || !rawPassword) {
      return { ok: false, error: 'Please enter both User ID and password.' };
    }

    try {
      const res = await api.post(
        '/auth/login',
        { userId: cleanUserId, password: rawPassword },
        20000
      );
      const authedUser = res?.user;
      if (!authedUser) {
        return { ok: false, error: 'Authentication failed. Please try again.' };
      }
      if (res?.token) {
        setAuthToken(res.token);
      }
      const boot = await api.get('/bootstrap', 20000);
      applyBootstrap(boot);
      setBackendConnected(true);
      setBackendError('');
      setBackendChecking(false);
      setCurrentUser(authedUser);
      setIsAuthenticated(true);
      saveAuthSession(authedUser);
      const role = (boot?.roles || roles).find((r) => r.id === authedUser.roleId);
      if (role && !role.permissions.includes(activePage)) {
        setActivePage(role.permissions[0] || 'dashboard');
      }
      addToast(`Signed in as ${authedUser.name} (${role?.name || 'Staff'})`, 'success');
      return { ok: true, user: authedUser };
    } catch (err) {
      if (err?.isHttpError) {
        setBackendConnected(true);
        setBackendError('');
        return { ok: false, error: err.message || 'Invalid User ID or password.' };
      }
      setBackendConnected(false);
      setBackendError(err?.message || 'Backend server unreachable');
    }

    // Fallback to local browser credentials ONLY when backend API server is unreachable
    const found = users.find(
      (u) => String(u.username || '').trim().toLowerCase() === cleanUserId.toLowerCase()
    );
    if (!found || !verifyLocalPassword(rawPassword, found)) {
      return { ok: false, error: 'Backend server unreachable and local User ID / password did not match.' };
    }
    if (found.status !== 'Active') {
      return { ok: false, error: 'This user account is inactive. Contact Owner / Admin.' };
    }
    setCurrentUser(found);
    setIsAuthenticated(true);
    saveAuthSession(found);
    const role = roles.find((r) => r.id === found.roleId);
    if (role && !role.permissions.includes(activePage)) {
      setActivePage(role.permissions[0] || 'dashboard');
    }
    logAudit('Authentication', 'User Login', `Signed in locally as ${found.username} (${role?.name})`, found);
    addToast('Backend unreachable — signed in to Local Session (changes will NOT save to PostgreSQL)', 'warning');
    return { ok: true, user: found };
  };

  const logout = () => {
    if (currentUser) {
      if (backendConnected) {
        api.post('/auth/logout', { actor: actorPayload }).catch(() => {});
      }
      logAudit('Authentication', 'User Logout', `Signed out ${currentUser.username || currentUser.name}`);
    }
    setAuthToken(null);
    saveAuthSession(null);
    setCurrentUser(null);
    setIsAuthenticated(false);
    setActivePage('dashboard');
  };

  const toggleRolePermission = async (roleId, moduleId) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/roles/${roleId}/permissions`, { moduleId, actor: actorPayload });
        if (item) {
          setRoles((prev) => prev.map((r) => (r.id === roleId ? item : r)));
        }
        logAudit('Access Control', 'Updated Permissions', `Toggled ${moduleId} access for role ${roleId}`);
        addToast('Role module permissions updated', 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to update role permissions');
        return false;
      }
    }

    setRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r;
        const has = r.permissions.includes(moduleId);
        const permissions = has ? r.permissions.filter((m) => m !== moduleId) : [...r.permissions, moduleId];
        return { ...r, permissions };
      })
    );
    logAudit('Access Control', 'Updated Permissions', `Toggled ${moduleId} access for role ${roleId}`);
    addToast('Role module permissions updated', 'success');
    return true;
  };

  const addUser = async (payload) => {
    const cleanUsername = String(payload.username || '').trim();
    const cleanPassword = String(payload.password || '');
    const cleanName = String(payload.name || '').trim();
    const cleanEmail = String(payload.email || '').trim();

    if (!cleanUsername || !cleanName || !cleanEmail) {
      addToast('User ID, full name, and email are required.', 'error');
      return false;
    }
    if (!isValidEmail(cleanEmail, true)) {
      addToast('Please enter a valid email address.', 'warning');
      return false;
    }
    if (!payload.roleId) {
      addToast('Please select a role.', 'warning');
      return false;
    }
    if (cleanPassword.length < 6) {
      addToast('Password must be at least 6 characters.', 'error');
      return false;
    }
    if (!isValidPhone10(payload.phone)) {
      addToast('Phone number must be exactly 10 digits.', 'warning');
      return false;
    }
    const dup = users.find(
      (u) => String(u.username || '').trim().toLowerCase() === cleanUsername.toLowerCase()
    );
    if (dup) {
      addToast(`User ID "${cleanUsername}" already exists.`, 'warning');
      return false;
    }

    if (backendConnected) {
      try {
        const { item } = await api.post('/users', {
          ...payload,
          username: cleanUsername,
          name: cleanName,
          email: cleanEmail,
          password: cleanPassword,
          actor: actorPayload
        });
        if (item) setUsers((prev) => [...prev, item]);
        logAudit('Users & Roles', 'User Created', `Added staff user ${cleanName} (${cleanUsername})`);
        addToast(`Added user ${cleanName} (${cleanUsername})`, 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to create user');
        return false;
      }
    }

    const id = nextCode('USR-', users, 'id');
    const newUser = {
      id,
      username: cleanUsername,
      name: cleanName,
      email: cleanEmail,
      roleId: payload.roleId,
      phone: payload.phone || '',
      shift: payload.shift || 'General',
      status: 'Active',
      passwordHash: hashLocalPassword(cleanPassword)
    };
    setUsers((prev) => [...prev, newUser]);
    logAudit('Users & Roles', 'User Created', `Added staff user ${cleanName} (${cleanUsername})`);
    addToast(`Added user ${cleanName} (${cleanUsername})`, 'success');
    return true;
  };

  const updateUser = async (userId, payload) => {
    const existing = users.find((u) => u.id === userId);
    if (!existing) return false;
    const cleanUsername = String(payload.username ?? existing.username ?? '').trim();
    const cleanName = String(payload.name ?? existing.name ?? '').trim();
    const cleanEmail = String(payload.email ?? existing.email ?? '').trim();
    const cleanRoleId = String(payload.roleId ?? existing.roleId ?? '').trim();
    const cleanPhone = String(payload.phone ?? existing.phone ?? '').trim();
    const cleanShift = payload.shift ?? existing.shift ?? 'General';

    if (!cleanUsername || !cleanName || !cleanEmail) {
      addToast('User ID, full name, and email are required.', 'error');
      return false;
    }
    if (!isValidEmail(cleanEmail, true)) {
      addToast('Please enter a valid email address.', 'warning');
      return false;
    }
    if (!cleanRoleId) {
      addToast('Please select a role.', 'warning');
      return false;
    }
    if (!isValidPhone10(cleanPhone)) {
      addToast('Phone number must be exactly 10 digits.', 'warning');
      return false;
    }
    const dup = users.find(
      (u) => u.id !== userId && String(u.username || '').trim().toLowerCase() === cleanUsername.toLowerCase()
    );
    if (dup) {
      addToast(`User ID "${cleanUsername}" already exists.`, 'warning');
      return false;
    }
    if (existing.roleId === 'role-owner' && cleanRoleId !== 'role-owner') {
      const otherOwners = users.filter(
        (u) => u.id !== userId && u.roleId === 'role-owner' && u.status === 'Active'
      );
      if (otherOwners.length === 0) {
        addToast('At least one active Owner / Admin account is required.', 'warning');
        return false;
      }
    }

    if (backendConnected) {
      try {
        const { item } = await api.put(`/users/${userId}`, {
          username: cleanUsername,
          name: cleanName,
          email: cleanEmail,
          roleId: cleanRoleId,
          phone: cleanPhone,
          shift: cleanShift,
          actor: actorPayload
        });
        if (item) {
          setUsers((prev) => prev.map((u) => (u.id === userId ? item : u)));
          if (currentUser?.id === userId) {
            setCurrentUser(item);
          }
        }
        logAudit('Users & Roles', 'User Updated', `Updated staff user ${cleanName} (${cleanUsername})`);
        addToast(`Updated user ${cleanName} (${cleanUsername})`, 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to update user');
        return false;
      }
    }

    const updatedUser = {
      ...existing,
      username: cleanUsername,
      name: cleanName,
      email: cleanEmail,
      roleId: cleanRoleId,
      phone: cleanPhone,
      shift: cleanShift
    };
    setUsers((prev) => prev.map((u) => (u.id === userId ? updatedUser : u)));
    if (currentUser?.id === userId) {
      setCurrentUser(updatedUser);
    }
    logAudit('Users & Roles', 'User Updated', `Updated staff user ${cleanName} (${cleanUsername})`);
    addToast(`Updated user ${cleanName} (${cleanUsername})`, 'success');
    return true;
  };

  const deleteUser = async (userId) => {
    if (userId === currentUser?.id) {
      addToast('Cannot delete currently signed-in user.', 'warning');
      return false;
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return false;
    if (userId === 'USR-01') {
      addToast('Cannot delete the primary Admin account.', 'warning');
      return false;
    }
    if (target.roleId === 'role-owner') {
      const otherOwners = users.filter(
        (u) => u.id !== userId && u.roleId === 'role-owner' && u.status === 'Active'
      );
      if (otherOwners.length === 0) {
        addToast('At least one active Owner / Admin account is required.', 'warning');
        return false;
      }
    }

    if (backendConnected) {
      try {
        await api.delete(`/users/${userId}`, { actor: actorPayload });
        setUsers((prev) => prev.filter((u) => u.id !== userId));
        logAudit('Users & Roles', 'User Deleted', `Deleted staff user ${target.name} (${target.username || userId})`);
        addToast(`Deleted user ${target.name}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete user');
        return false;
      }
    }

    setUsers((prev) => prev.filter((u) => u.id !== userId));
    logAudit('Users & Roles', 'User Deleted', `Deleted staff user ${target.name} (${target.username || userId})`);
    addToast(`Deleted user ${target.name}`, 'info');
    return true;
  };

  const updateUserPassword = async (userId, newPassword) => {
    const cleanPassword = String(newPassword || '');
    if (cleanPassword.length < 6) {
      addToast('Password must be at least 6 characters.', 'error');
      return false;
    }
    if (backendConnected) {
      try {
        await api.patch(`/users/${userId}/password`, {
          password: cleanPassword,
          actor: actorPayload
        });
        logAudit('Users & Roles', 'Password Updated', `Updated password for ${userId}`);
        addToast('Staff password updated successfully', 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to update password');
        return false;
      }
    }

    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, passwordHash: hashLocalPassword(cleanPassword) } : u))
    );
    logAudit('Users & Roles', 'Password Updated', `Updated password for ${userId}`);
    addToast('Staff password updated successfully', 'success');
    return true;
  };

  const toggleUserStatus = async (userId) => {
    if (userId === currentUser?.id) {
      addToast('Cannot deactivate currently signed-in user.', 'warning');
      return false;
    }
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/users/${userId}/toggle`, { actor: actorPayload });
        if (item) {
          setUsers((prev) => prev.map((u) => (u.id === userId ? item : u)));
        }
        logAudit('Users & Roles', 'Status Changed', `Toggled active status for ${userId}`);
        addToast('User status updated', 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to update user status');
        return false;
      }
    }

    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: u.status === 'Active' ? 'Inactive' : 'Active' } : u))
    );
    logAudit('Users & Roles', 'Status Changed', `Toggled active status for ${userId}`);
    return true;
  };

  // Customer actions
  const addCustomer = async (payload) => {
    if (!String(payload.companyName || '').trim()) {
      addToast('Company Name is required.', 'warning');
      return null;
    }
    if (!isValidPhone10(payload.mobile)) {
      addToast('Mobile number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (!isValidPhone10(payload.whatsapp)) {
      addToast('WhatsApp number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (!isValidEmail(payload.email, false)) {
      addToast('Please enter a valid customer email address.', 'warning');
      return null;
    }
    const duplicate = customers.find(
      (c) => c.companyName.trim().toLowerCase() === String(payload.companyName || '').trim().toLowerCase()
    );
    if (duplicate) {
      addToast(`Customer "${duplicate.companyName}" already exists (${duplicate.customerCode}).`, 'warning');
      return duplicate;
    }

    if (backendConnected) {
      try {
        const { item, duplicate: serverDup } = await api.post('/customers', { ...payload, actor: actorPayload });
        if (!item) return null;
        setCustomers((prev) => upsertById(prev, item, true));
        if (serverDup) {
          addToast(`Customer "${item.companyName}" already exists (${item.customerCode}).`, 'warning');
          return item;
        }
        logAudit('Customers', 'Customer Created', `Created ${item.companyName} (${item.customerCode})`);
        addToast(`Customer ${item.companyName} created (${item.customerCode})`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save customer');
        return null;
      }
    }

    const code = nextCode('CUST-', customers, 'customerCode');
    const newCust = {
      id: code,
      customerCode: code,
      status: 'Active',
      createdAt: todayISO(),
      ...payload
    };
    setCustomers((prev) => [newCust, ...prev]);
    logAudit('Customers', 'Customer Created', `Created ${newCust.companyName} (${code})`);
    addToast(`Customer ${newCust.companyName} created (${code})`, 'success');
    return newCust;
  };

  const updateCustomer = async (id, updates) => {
    if (updates.companyName !== undefined && !String(updates.companyName || '').trim()) {
      addToast('Company Name is required.', 'warning');
      return null;
    }
    if (updates.mobile !== undefined && !isValidPhone10(updates.mobile)) {
      addToast('Mobile number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (updates.whatsapp !== undefined && !isValidPhone10(updates.whatsapp)) {
      addToast('WhatsApp number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (updates.email !== undefined && !isValidEmail(updates.email, false)) {
      addToast('Please enter a valid customer email address.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.put(`/customers/${id}`, { ...updates, actor: actorPayload });
        if (item) {
          setCustomers((prev) => prev.map((c) => (c.id === id ? item : c)));
        }
        logAudit('Customers', 'Customer Updated', `Updated customer profile ${id}`);
        addToast('Customer details updated', 'success');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to update customer');
        return null;
      }
    }

    setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
    logAudit('Customers', 'Customer Updated', `Updated customer profile ${id}`);
    addToast('Customer details updated', 'success');
    return true;
  };

  const toggleCustomerStatus = async (id) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/customers/${id}/toggle`, { actor: actorPayload });
        if (item) {
          setCustomers((prev) => prev.map((c) => (c.id === id ? item : c)));
        }
        logAudit('Customers', 'Customer Status', `Toggled Active/Inactive status for ${id}`);
        addToast('Customer status updated', 'info');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to toggle customer status');
        return null;
      }
    }

    setCustomers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: c.status === 'Active' ? 'Inactive' : 'Active' } : c))
    );
    logAudit('Customers', 'Customer Status', `Toggled Active/Inactive status for ${id}`);
    addToast('Customer status updated', 'info');
    return true;
  };

  // HVAC Projects & Service Jobs
  const addJob = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/jobs', { ...payload, actor: actorPayload });
        if (!item) return null;
        setJobs((prev) => upsertById(prev, item, true));
        const cust = customers.find((c) => c.id === item.customerId);
        logAudit('Projects & Jobs', 'Job Created', `Created ${item.jobNumber} (${item.partName}) for ${cust?.companyName || item.customerId}`);
        addToast(`Project / Job ${item.jobNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create project / job');
        return null;
      }
    }

    const jobNumber = nextCode('JOB-2026-', jobs, 'jobNumber');
    const newJob = {
      id: jobNumber,
      jobNumber,
      completedQty: 0,
      rejectedQty: 0,
      actualCompletionDate: '',
      attachments: [],
      quotationId: '',
      businessLine: 'Commercial HVAC Project',
      siteLocation: '',
      ...payload
    };
    setJobs((prev) => [newJob, ...prev]);
    const cust = customers.find((c) => c.id === newJob.customerId);
    logAudit('Projects & Jobs', 'Job Created', `Created ${jobNumber} (${newJob.partName}) for ${cust?.companyName || newJob.customerId}`);
    addToast(`Project / Job ${jobNumber} created`, 'success');
    return newJob;
  };

  const updateJob = async (jobId, updates) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/jobs/${jobId}`, { ...updates, actor: actorPayload });
        if (item) {
          setJobs((prev) => prev.map((j) => (j.id === jobId ? item : j)));
        }
        logAudit('Projects & Jobs', 'Job Updated', `Updated ${jobId}${updates.status ? ` → Status: ${updates.status}` : ''}`);
        addToast(`Updated ${jobId}`, 'success');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to update project / job');
        return null;
      }
    }

    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const merged = { ...j, ...updates };
        if (updates.status === 'Completed' && !merged.actualCompletionDate) {
          merged.actualCompletionDate = todayISO();
        }
        return merged;
      })
    );
    logAudit('Projects & Jobs', 'Job Updated', `Updated ${jobId}${updates.status ? ` → Status: ${updates.status}` : ''}`);
    addToast(`Updated ${jobId}`, 'success');
    return true;
  };

  const deleteJob = async (jobId) => {
    const target = jobs.find((j) => j.id === jobId);
    if (!target) return false;

    const cleanupLocalState = () => {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      setProductionEntries((prev) => prev.filter((p) => p.jobId !== jobId));
      setDispatches((prev) =>
        prev.map((d) =>
          d.jobId === jobId ? { ...d, jobId: '', jobReference: d.jobReference || target.jobNumber || '' } : d
        )
      );
      setQuotations((prev) =>
        prev.map((q) =>
          q.convertedJobId === jobId
            ? { ...q, convertedJobId: '', status: q.status === 'Converted' ? 'Approved' : q.status }
            : q
        )
      );
    };

    if (backendConnected) {
      try {
        await api.delete(`/jobs/${jobId}`, { actor: actorPayload });
        cleanupLocalState();
        logAudit('Projects & Jobs', 'Job Deleted', `Deleted ${target.jobNumber || jobId} (${target.partName})`);
        addToast(`Deleted project / job ${target.jobNumber || jobId}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete project / job');
        return false;
      }
    }

    cleanupLocalState();
    logAudit('Projects & Jobs', 'Job Deleted', `Deleted ${target.jobNumber || jobId} (${target.partName})`);
    addToast(`Deleted project / job ${target.jobNumber || jobId}`, 'info');
    return true;
  };

  // Site Work & Service Log actions
  const addProductionEntry = async (payload) => {
    if (backendConnected) {
      try {
        const { item, updatedJob } = await api.post('/site-logs', { ...payload, actor: actorPayload });
        if (!item) return null;
        setProductionEntries((prev) => upsertById(prev, item, true));
        if (updatedJob) {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }
        logAudit(
          'Site Work',
          'Site Log Saved',
          `${payload.jobId}: +${payload.completedQty} completed, ${payload.rejectedQty} rework (${payload.operatorName})`
        );
        addToast(`Site progress logged for ${payload.jobId}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save site work log');
        return null;
      }
    }

    const id = nextCode('SIT-', productionEntries, 'id');
    const matchedJob = jobs.find((j) => j.id === payload.jobId || j.jobNumber === payload.jobId);
    const entry = {
      id,
      date: todayISO(),
      ...payload,
      jobId: matchedJob ? matchedJob.id : payload.jobId,
      jobReference: matchedJob ? '' : payload.jobId
    };
    setProductionEntries((prev) => [entry, ...prev]);
    if (matchedJob) {
      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== matchedJob.id) return j;
          const newCompleted = Math.min(j.quantity, (j.completedQty || 0) + Number(payload.completedQty || 0));
          const newRejected = (j.rejectedQty || 0) + Number(payload.rejectedQty || 0);
          let nextStatus = j.status;
          if (['PO Received', 'Material Pending', 'Site Survey'].includes(j.status)) {
            nextStatus = 'Work in Progress';
          }
          if (newCompleted >= j.quantity && nextStatus === 'Work in Progress') {
            nextStatus = 'Completed';
          }
          return {
            ...j,
            completedQty: newCompleted,
            rejectedQty: newRejected,
            status: nextStatus,
            actualCompletionDate: nextStatus === 'Completed' && !j.actualCompletionDate ? todayISO() : j.actualCompletionDate
          };
        })
      );
    }
    logAudit(
      'Site Work',
      'Site Log Saved',
      `${payload.jobId}: +${payload.completedQty} completed, ${payload.rejectedQty} rework (${payload.operatorName})`
    );
    addToast(`Site progress logged for ${payload.jobId}`, 'success');
    return entry;
  };

  const updateProductionEntry = async (id, payload) => {
    const existing = productionEntries.find((e) => e.id === id);
    if (!existing) return null;

    if (backendConnected) {
      try {
        const { item, updatedJobs } = await api.put(`/site-logs/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setProductionEntries((prev) => prev.map((e) => (e.id === id ? item : e)));
        if (Array.isArray(updatedJobs) && updatedJobs.length > 0) {
          setJobs((prev) => prev.map((j) => updatedJobs.find((u) => u.id === j.id) || j));
        }
        logAudit('Site Work', 'Site Log Updated', `Updated ${id} (${payload.jobId})`);
        addToast(`Updated site entry ${id}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update site work log');
        return null;
      }
    }

    const matchedJob = jobs.find((j) => j.id === payload.jobId || j.jobNumber === payload.jobId);
    const updated = {
      ...existing,
      ...payload,
      jobId: matchedJob ? matchedJob.id : payload.jobId,
      jobReference: matchedJob ? '' : payload.jobId
    };
    setProductionEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));

    const oldComp = Number(existing.completedQty || 0);
    const oldRej = Number(existing.rejectedQty || 0);
    const newComp = Number(payload.completedQty || 0);
    const newRej = Number(payload.rejectedQty || 0);
    setJobs((prev) =>
      prev.map((j) => {
        if (existing.jobId === matchedJob?.id && j.id === matchedJob?.id) {
          const nextComp = Math.max(0, Math.min(j.quantity, (j.completedQty || 0) + (newComp - oldComp)));
          const nextRej = Math.max(0, (j.rejectedQty || 0) + (newRej - oldRej));
          return { ...j, completedQty: nextComp, rejectedQty: nextRej };
        }
        if (j.id === existing.jobId) {
          return {
            ...j,
            completedQty: Math.max(0, (j.completedQty || 0) - oldComp),
            rejectedQty: Math.max(0, (j.rejectedQty || 0) - oldRej)
          };
        }
        if (j.id === matchedJob?.id) {
          return {
            ...j,
            completedQty: Math.min(j.quantity, (j.completedQty || 0) + newComp),
            rejectedQty: (j.rejectedQty || 0) + newRej
          };
        }
        return j;
      })
    );
    logAudit('Site Work', 'Site Log Updated', `Updated ${id} (${payload.jobId})`);
    addToast(`Updated site entry ${id}`, 'success');
    return updated;
  };

  // AMC & Service Contract actions
  const addAmcContract = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/amc', { ...payload, actor: actorPayload });
        if (!item) return null;
        setAmcContracts((prev) => upsertById(prev, item, true));
        logAudit('AMC & Service', 'Contract Added', `Registered ${item.contractNumber} (${item.siteName})`);
        addToast(`AMC Contract ${item.contractNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save AMC contract');
        return null;
      }
    }

    const id = nextCode('AMC-', amcContracts, 'id');
    const contractNumber = nextCode('AMC-2026-', amcContracts, 'contractNumber');
    const newAmc = {
      id,
      contractNumber,
      visitsCompleted: 0,
      visitsPlanned: payload.frequency === 'Monthly' ? 12 : payload.frequency === 'Bi-Monthly' ? 6 : 4,
      ...payload
    };
    setAmcContracts((prev) => [newAmc, ...prev]);
    logAudit('AMC & Service', 'Contract Added', `Registered ${contractNumber} (${newAmc.siteName})`);
    addToast(`AMC Contract ${contractNumber} created`, 'success');
    return newAmc;
  };

  const updateAmcStatus = async (contractId, status) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/amc/${contractId}/status`, { status, actor: actorPayload });
        if (item) {
          setAmcContracts((prev) => prev.map((c) => (c.id === contractId ? item : c)));
        }
        logAudit('AMC & Service', 'Status Changed', `AMC ${contractId} status → ${status}`);
        addToast(`Contract ${contractId} marked ${status}`, 'info');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to update AMC status');
        return null;
      }
    }

    setAmcContracts((prev) => prev.map((c) => (c.id === contractId ? { ...c, status } : c)));
    logAudit('AMC & Service', 'Status Changed', `AMC ${contractId} status → ${status}`);
    addToast(`Contract ${contractId} marked ${status}`, 'info');
    return true;
  };

  const addServiceLog = async (payload) => {
    if (backendConnected) {
      try {
        const { item, updatedAmc, expense } = await api.post('/service-logs', { ...payload, actor: actorPayload });
        if (!item) return null;
        setServiceLogs((prev) => upsertById(prev, item, true));
        if (updatedAmc) {
          setAmcContracts((prev) => prev.map((c) => (c.id === updatedAmc.id ? updatedAmc : c)));
        }
        if (expense) {
          setExpenses((prev) => upsertById(prev, expense, true));
        }
        logAudit('AMC & Service', `${payload.type} Logged`, `${payload.contractId}: ${payload.description}`);
        addToast(`${payload.type} logged for ${payload.contractId}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save service log');
        return null;
      }
    }

    const id = nextCode('SRV-', serviceLogs, 'id');
    const rec = { id, date: todayISO(), ...payload };
    setServiceLogs((prev) => [rec, ...prev]);
    if (payload.type === 'Breakdown') {
      setAmcContracts((prev) => prev.map((c) => (c.id === payload.contractId ? { ...c, status: 'Breakdown Call' } : c)));
    } else if (payload.status === 'Scheduled') {
      setAmcContracts((prev) => prev.map((c) => (c.id === payload.contractId ? { ...c, status: 'PM Due' } : c)));
    } else if (payload.status === 'Completed') {
      setAmcContracts((prev) =>
        prev.map((c) =>
          c.id === payload.contractId
            ? { ...c, visitsCompleted: Math.min(c.visitsPlanned || 12, (c.visitsCompleted || 0) + 1), status: 'Active' }
            : c
        )
      );
    }
    if (Number(payload.cost) > 0) {
      const expId = nextCode('EXP-', expenses, 'id');
      setExpenses((prev) => [
        {
          id: expId,
          date: todayISO(),
          category: 'Tools & Refrigerant',
          description: `${payload.contractId} - ${payload.description}`,
          amount: Number(payload.cost),
          vendor: payload.technician || 'AB Enterprise Service Team',
          jobId: ''
        },
        ...prev
      ]);
    }
    logAudit('AMC & Service', `${payload.type} Logged`, `${payload.contractId}: ${payload.description}`);
    addToast(`${payload.type} logged for ${payload.contractId}`, 'success');
    return rec;
  };

  const completeServiceLog = async (srvId) => {
    const target = serviceLogs.find((r) => r.id === srvId);
    if (backendConnected) {
      try {
        const { item, updatedAmc } = await api.patch(`/service-logs/${srvId}/complete`, { actor: actorPayload });
        if (item) {
          setServiceLogs((prev) => prev.map((r) => (r.id === srvId ? item : r)));
        }
        if (updatedAmc) {
          setAmcContracts((prev) => prev.map((c) => (c.id === updatedAmc.id ? updatedAmc : c)));
        }
        logAudit('AMC & Service', 'Service Completed', `Completed ${srvId}${target ? ` on ${target.contractId}` : ''}`);
        addToast(`Marked ${srvId} completed`, 'success');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to complete service log');
        return null;
      }
    }

    setServiceLogs((prev) => prev.map((r) => (r.id === srvId ? { ...r, status: 'Completed' } : r)));
    if (target) {
      setAmcContracts((prev) =>
        prev.map((c) =>
          c.id === target.contractId
            ? {
                ...c,
                status: 'Active',
                visitsCompleted:
                  target.type === 'Preventive Maintenance'
                    ? Math.min(c.visitsPlanned || 12, (c.visitsCompleted || 0) + 1)
                    : c.visitsCompleted
              }
            : c
        )
      );
      logAudit('AMC & Service', 'Service Completed', `Completed ${srvId} on ${target.contractId}`);
      addToast(`Marked ${srvId} completed`, 'success');
    }
    return true;
  };

  // Materials & Stock Transactions
  const addMaterial = async (payload) => {
    if (backendConnected) {
      try {
        const { item, stockTx } = await api.post('/materials', { ...payload, actor: actorPayload });
        if (!item) return null;
        setMaterials((prev) => upsertById(prev, item, false));
        if (stockTx) {
          setStockTransactions((prev) => upsertById(prev, stockTx, true));
        }
        logAudit('HVAC Materials', 'Material Added', `Added ${item.name} (${item.size})`);
        addToast(`Added material ${item.name}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save material');
        return null;
      }
    }

    const id = nextCode('MAT-', materials, 'id');
    const initialQty = Number(payload.stockQty || 0);
    const mat = { id, ...payload, stockQty: initialQty };
    setMaterials((prev) => [...prev, mat]);
    if (initialQty > 0) {
      const txId = nextCode('STK-', stockTransactions, 'id');
      setStockTransactions((prev) => [
        {
          id: txId,
          date: todayISO(),
          type: 'Inward',
          materialId: id,
          jobId: '',
          quantity: initialQty,
          scrapQty: 0,
          unitCost: Number(payload.purchasePrice || 0),
          reference: 'OPENING-STK',
          notes: 'Opening stock via HVAC Material Master'
        },
        ...prev
      ]);
    }
    logAudit('HVAC Materials', 'Material Added', `Added ${mat.name} (${mat.size})`);
    addToast(`Added material ${mat.name}`, 'success');
    return mat;
  };

  const recordStockTransaction = async (payload) => {
    const mat = materials.find((m) => m.id === payload.materialId);
    if (!mat) {
      addToast('Please select a valid material.', 'warning');
      return false;
    }
    const qty = Number(payload.quantity || 0);
    const scrap = Number(payload.scrapQty || 0);
    if (payload.type !== 'Inward' && qty > mat.stockQty) {
      addToast(`Insufficient stock for ${mat.name}. Available: ${mat.stockQty} ${mat.uom}`, 'error');
      return false;
    }

    if (backendConnected) {
      try {
        const { item, updatedMaterial } = await api.post('/stock-transactions', { ...payload, actor: actorPayload });
        if (!item) return false;
        setStockTransactions((prev) => upsertById(prev, item, true));
        if (updatedMaterial) {
          setMaterials((prev) => prev.map((m) => (m.id === updatedMaterial.id ? updatedMaterial : m)));
        }
        logAudit('Inventory', `Stock ${payload.type}`, `${qty} ${mat.uom} of ${mat.name}${payload.jobId ? ` for ${payload.jobId}` : ''}`);
        addToast(`Stock ${payload.type} recorded (${qty} ${mat.uom})`, 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to record stock transaction');
        return false;
      }
    }

    const id = nextCode('STK-', stockTransactions, 'id');
    const tx = {
      id,
      date: todayISO(),
      unitCost: mat.purchasePrice,
      scrapQty: scrap,
      ...payload,
      quantity: qty
    };
    setStockTransactions((prev) => [tx, ...prev]);
    setMaterials((prev) =>
      prev.map((m) => {
        if (m.id !== mat.id) return m;
        const delta = payload.type === 'Inward' ? qty : -qty;
        return { ...m, stockQty: Math.max(0, m.stockQty + delta) };
      })
    );
    logAudit('Inventory', `Stock ${payload.type}`, `${qty} ${mat.uom} of ${mat.name}${payload.jobId ? ` for ${payload.jobId}` : ''}`);
    addToast(`Stock ${payload.type} recorded (${qty} ${mat.uom})`, 'success');
    return true;
  };

  // HVAC Tools & Refrigerant Consumables
  const addToolingItem = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/tooling', { ...payload, actor: actorPayload });
        if (!item) return null;
        setTooling((prev) => upsertById(prev, item, false));
        logAudit('Tools & Refrigerant', 'Item Added', `Added ${item.name} (${item.id})`);
        addToast(`Added ${item.name}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save tool / refrigerant item');
        return null;
      }
    }

    const id = nextCode('TOL-', tooling, 'id');
    const newItem = { id, ...payload };
    setTooling((prev) => [...prev, newItem]);
    logAudit('Tools & Refrigerant', 'Item Added', `Added ${payload.name} (${id})`);
    addToast(`Added ${payload.name}`, 'success');
    return newItem;
  };

  const recordToolingTransaction = async (payload) => {
    const tool = tooling.find((t) => t.id === payload.toolingId);
    if (!tool) {
      addToast('Please select a valid tool / refrigerant item.', 'warning');
      return false;
    }
    const qty = Number(payload.quantity || 0);
    if (payload.type !== 'Purchase' && qty > tool.stockQty) {
      addToast(`Insufficient balance (${tool.stockQty} ${tool.uom} available)`, 'error');
      return false;
    }

    if (backendConnected) {
      try {
        const { item, updatedTooling } = await api.post('/tooling-logs', { ...payload, actor: actorPayload });
        if (!item) return false;
        setToolingLogs((prev) => upsertById(prev, item, true));
        if (updatedTooling) {
          setTooling((prev) => prev.map((t) => (t.id === updatedTooling.id ? updatedTooling : t)));
        }
        logAudit('Tools & Refrigerant', payload.type, `${qty} ${tool.uom} of ${tool.name}${payload.jobId ? ` → ${payload.jobId}` : ''}`);
        addToast(`${payload.type} logged`, 'success');
        return true;
      } catch (e) {
        syncError(e, 'Failed to save tooling transaction');
        return false;
      }
    }

    const id = nextCode('TLG-', toolingLogs, 'id');
    setToolingLogs((prev) => [
      { id, date: todayISO(), unitCost: tool.unitCost, ...payload, quantity: qty },
      ...prev
    ]);
    setTooling((prev) =>
      prev.map((t) =>
        t.id === tool.id ? { ...t, stockQty: t.stockQty + (payload.type === 'Purchase' ? qty : -qty) } : t
      )
    );
    logAudit('Tools & Refrigerant', payload.type, `${qty} ${tool.uom} of ${tool.name}${payload.jobId ? ` → ${payload.jobId}` : ''}`);
    addToast(`${payload.type} logged`, 'success');
    return true;
  };

  // Quotations
  const addQuotation = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/quotations', {
          terms: COMPANY_INFO.defaultTerms,
          ...payload,
          actor: actorPayload
        });
        if (!item) return null;
        setQuotations((prev) => upsertById(prev, item, true));
        logAudit(
          'Quotations',
          item.status === 'Draft' ? 'Draft Saved' : 'Quotation Created',
          `${item.status === 'Draft' ? 'Saved draft' : 'Created'} ${item.quotationNumber} for ${item.partName}`
        );
        addToast(
          item.status === 'Draft'
            ? `Quotation ${item.quotationNumber} saved as draft`
            : `Quotation ${item.quotationNumber} created`,
          'success'
        );
        return item;
      } catch (e) {
        syncError(e, 'Failed to save quotation');
        return null;
      }
    }

    const quotationNumber = nextCode('QTN-2026-', quotations, 'quotationNumber');
    const qtn = {
      id: quotationNumber,
      quotationNumber,
      date: todayISO(),
      convertedJobId: '',
      terms: COMPANY_INFO.defaultTerms,
      ...payload
    };
    setQuotations((prev) => [qtn, ...prev]);
    logAudit('Quotations', qtn.status === 'Draft' ? 'Draft Saved' : 'Quotation Created', `${qtn.status === 'Draft' ? 'Saved draft' : 'Created'} ${quotationNumber} for ${payload.partName}`);
    addToast(
      qtn.status === 'Draft'
        ? `Quotation ${quotationNumber} saved as draft`
        : `Quotation ${quotationNumber} created`,
      'success'
    );
    return qtn;
  };

  const updateQuotation = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.put(`/quotations/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setQuotations((prev) => prev.map((q) => (q.id === id ? item : q)));
        logAudit('Quotations', item.status === 'Draft' ? 'Draft Saved' : 'Quotation Updated', `Updated ${id} (${item.partName || ''})`);
        addToast(
          item.status === 'Draft' ? `Quotation ${id} saved as draft` : `Quotation ${id} updated`,
          'success'
        );
        return item;
      } catch (e) {
        syncError(e, 'Failed to update quotation');
        return null;
      }
    }

    setQuotations((prev) => prev.map((q) => (q.id === id ? { ...q, ...payload } : q)));
    logAudit('Quotations', payload.status === 'Draft' ? 'Draft Saved' : 'Quotation Updated', `Updated ${id} (${payload.partName || ''})`);
    addToast(
      payload.status === 'Draft' ? `Quotation ${id} saved as draft` : `Quotation ${id} updated`,
      'success'
    );
    return true;
  };

  const updateQuotationStatus = async (id, status) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/quotations/${id}/status`, { status, actor: actorPayload });
        if (item) {
          setQuotations((prev) => prev.map((q) => (q.id === id ? item : q)));
        }
        logAudit('Quotations', 'Status Updated', `${id} marked ${status}`);
        addToast(`Quotation ${id} marked ${status}`, 'info');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to update quotation status');
        return null;
      }
    }

    setQuotations((prev) => prev.map((q) => (q.id === id ? { ...q, status } : q)));
    logAudit('Quotations', 'Status Updated', `${id} marked ${status}`);
    return true;
  };

  const convertQuotationToJob = async (qtnId) => {
    const qtn = quotations.find((q) => q.id === qtnId);
    if (!qtn) return null;
    if (qtn.convertedJobId) {
      addToast(`Quotation already converted to ${qtn.convertedJobId}`, 'warning');
      return null;
    }

    if (backendConnected) {
      try {
        const { job } = await api.post(`/quotations/${qtnId}/convert`, { actor: actorPayload });
        if (!job) return null;
        setJobs((prev) => upsertById(prev, job, true));
        setQuotations((prev) =>
          prev.map((q) => (q.id === qtnId ? { ...q, status: 'Converted', convertedJobId: job.id } : q))
        );
        logAudit('Quotations', 'Converted to Project', `Converted ${qtnId} → ${job.jobNumber}`);
        addToast(`Converted ${qtnId} to ${job.jobNumber}`, 'success');
        return job;
      } catch (e) {
        syncError(e, 'Failed to convert quotation to project');
        return null;
      }
    }

    const gross = getQuotationGross(qtn);
    const totalLineQty =
      Array.isArray(qtn.items) && qtn.items.length > 0
        ? qtn.items.reduce((s, it) => s + Number(it.qty || 0), 0)
        : Number(qtn.quantity || 1);
    const effectiveTotal = Math.round(gross * (1 - (qtn.discountPercent || 0) / 100));
    const perUnitRate = Math.round(effectiveTotal / Math.max(1, totalLineQty));

    const jobNumber = nextCode('JOB-2026-', jobs, 'jobNumber');
    const newJob = {
      id: jobNumber,
      jobNumber,
      customerId: qtn.customerId,
      customerPoNumber: `PO-${qtn.quotationNumber}`,
      businessLine: qtn.businessLine || 'Commercial HVAC Project',
      partName: qtn.partName,
      drawingNumber: qtn.drawingNumber || 'HVAC-SITE-BOQ',
      drawingRevision: 'Rev A',
      partDescription: `Converted from ${qtn.quotationNumber}`,
      materialGrade: qtn.materialGrade || 'HVAC Equipment & Piping',
      rawMaterialSize: `${totalLineQty} BOQ Line Units`,
      siteLocation: qtn.siteName || '',
      quantity: totalLineQty,
      completedQty: 0,
      rejectedQty: 0,
      actualCompletionDate: '',
      attachments: [],
      machineId: amcContracts.find((c) => c.customerId === qtn.customerId)?.id || '',
      operations: [
        'Stage 1: Site Survey & Piping Layout',
        'Stage 2: Material Delivery & Mounting',
        'Stage 3: Pressure Test & Vacuuming',
        'Stage 4: Commissioning & Handover'
      ],
      ratePerPiece: perUnitRate,
      estimatedCostPerPiece: Math.round(perUnitRate * 0.72),
      estimatedMachiningTimeHrs: Math.max(12, totalLineQty * 4),
      startDate: todayISO(),
      expectedDeliveryDate: '2026-12-28',
      priority: 'Normal',
      status: 'PO Received',
      specialInstructions: qtn.terms,
      quotationId: qtn.id
    };
    setJobs((prev) => [newJob, ...prev]);
    setQuotations((prev) =>
      prev.map((q) => (q.id === qtnId ? { ...q, status: 'Converted', convertedJobId: newJob.id } : q))
    );
    logAudit('Quotations', 'Converted to Project', `Converted ${qtnId} → ${newJob.jobNumber}`);
    addToast(`Converted ${qtnId} to ${newJob.jobNumber}`, 'success');
    return newJob;
  };

  // Invoices & Payments
  const addInvoice = async (payload) => {
    const isProforma = payload.docType === 'Proforma';
    if (backendConnected) {
      try {
        const { item } = await api.post('/invoices', { ...payload, actor: actorPayload });
        if (!item) return null;
        setInvoices((prev) => upsertById(prev, item, true));
        logAudit('Billing', `${isProforma ? 'Proforma' : 'Tax'} Invoice Generated`, `Generated ${item.invoiceNumber}`);
        addToast(`${isProforma ? 'Proforma' : 'Tax'} Invoice ${item.invoiceNumber} generated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save invoice');
        return null;
      }
    }

    const invNum = isProforma
      ? nextCode('PI-2026-', invoices.filter((i) => i.docType === 'Proforma'), 'id').replace('PI-2026-', '')
      : nextCode('INV-2026-', invoices.filter((i) => i.docType !== 'Proforma'), 'invoiceNumber');
    const id = isProforma ? `PI-2026-${invNum}` : invNum;
    const inv = {
      id,
      invoiceNumber: invNum,
      date: todayISO(),
      paidAmount: 0,
      status: 'Unpaid',
      applyRoundOff: true,
      ...payload
    };
    setInvoices((prev) => [inv, ...prev]);
    logAudit('Billing', `${isProforma ? 'Proforma' : 'Tax'} Invoice Generated`, `Generated ${inv.invoiceNumber}`);
    addToast(`${isProforma ? 'Proforma' : 'Tax'} Invoice ${inv.invoiceNumber} generated`, 'success');
    return inv;
  };

  const updateInvoice = async (id, payload) => {
    const existing = invoices.find((i) => i.id === id);
    if (!existing) return null;

    if (backendConnected) {
      try {
        const { item } = await api.put(`/invoices/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setInvoices((prev) => prev.map((i) => (i.id === id ? item : i)));
        logAudit('Billing', 'Invoice Updated', `Updated ${item.docType} ${item.invoiceNumber}`);
        addToast(`${item.docType} ${item.invoiceNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update invoice');
        return null;
      }
    }

    const paidAmount = Number(existing.paidAmount || 0);
    const grandTotal = Number(payload.grandTotal || 0);
    let nextStatus = existing.status;
    if (grandTotal > 0) {
      nextStatus = paidAmount >= grandTotal ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';
    }
    const updated = { ...existing, ...payload, status: nextStatus };
    setInvoices((prev) => prev.map((i) => (i.id === id ? updated : i)));
    logAudit('Billing', 'Invoice Updated', `Updated ${updated.docType} ${updated.invoiceNumber}`);
    addToast(`${updated.docType} ${updated.invoiceNumber} updated`, 'success');
    return updated;
  };

  const recordPayment = async (payload) => {
    const inv = invoices.find((i) => i.id === payload.invoiceId);
    if (!inv) {
      addToast('Invoice not found.', 'error');
      return null;
    }
    const cust = customers.find((c) => c.id === inv.customerId);
    const taxable = getInvoiceTaxable(inv);
    const gst = computeGstSplit(taxable, cust?.state, inv.gstRate, inv.applyRoundOff);
    const amt = Number(payload.amount || 0);

    if (backendConnected) {
      try {
        const { item, updatedInvoice } = await api.post('/payments', {
          ...payload,
          grandTotal: gst.grandTotal,
          actor: actorPayload
        });
        if (!item) return null;
        setPayments((prev) => upsertById(prev, item, true));
        if (updatedInvoice) {
          setInvoices((prev) => prev.map((i) => (i.id === updatedInvoice.id ? updatedInvoice : i)));
        }
        logAudit('Billing', 'Payment Receipt', `Received ₹${amt.toLocaleString('en-IN')} against ${inv.invoiceNumber}`);
        addToast(`Payment of ₹${amt.toLocaleString('en-IN')} recorded`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to record payment');
        return null;
      }
    }

    const newPaid = Math.min(gst.grandTotal, (inv.paidAmount || 0) + amt);
    const nextStatus = newPaid >= gst.grandTotal ? 'Paid' : newPaid > 0 ? 'Partial' : inv.status;
    const payId = nextCode('PAY-', payments, 'id');
    const rec = { id: payId, date: todayISO(), customerId: inv.customerId, ...payload, amount: amt };
    setPayments((prev) => [rec, ...prev]);
    setInvoices((prev) =>
      prev.map((i) => (i.id === inv.id ? { ...i, paidAmount: newPaid, status: nextStatus } : i))
    );
    logAudit('Billing', 'Payment Receipt', `Received ₹${amt.toLocaleString('en-IN')} against ${inv.invoiceNumber}`);
    addToast(`Payment of ₹${amt.toLocaleString('en-IN')} recorded`, 'success');
    return rec;
  };

  // Expenses
  const addExpense = async (payload) => {
    const amt = Number(payload.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast('Expense amount must be greater than zero.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/expenses', { ...payload, actor: actorPayload });
        if (!item) return null;
        setExpenses((prev) => upsertById(prev, item, true));
        logAudit('Expenses', 'Expense Recorded', `${item.category}: ₹${Number(item.amount).toLocaleString('en-IN')} (${item.description})`);
        addToast(`Expense recorded: ${item.category}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save expense');
        return null;
      }
    }

    const id = nextCode('EXP-', expenses, 'id');
    const exp = { id, date: payload.date || todayISO(), ...payload, amount: Number(payload.amount || 0) };
    setExpenses((prev) => [exp, ...prev]);
    logAudit('Expenses', 'Expense Recorded', `${exp.category}: ₹${exp.amount.toLocaleString('en-IN')} (${exp.description})`);
    addToast(`Expense recorded: ${exp.category}`, 'success');
    return exp;
  };

  const updateExpense = async (id, payload) => {
    const existing = expenses.find((e) => e.id === id);
    if (!existing) return null;
    const amt = Number(payload.amount ?? existing.amount ?? 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast('Expense amount must be greater than zero.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.put(`/expenses/${id}`, { ...payload, amount: amt, actor: actorPayload });
        if (!item) return null;
        setExpenses((prev) => prev.map((e) => (e.id === id ? item : e)));
        logAudit('Expenses', 'Expense Updated', `Updated ${id}: ${item.category} ₹${Number(item.amount).toLocaleString('en-IN')}`);
        addToast(`Expense ${id} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update expense');
        return null;
      }
    }

    const updated = { ...existing, ...payload, amount: amt };
    setExpenses((prev) => prev.map((e) => (e.id === id ? updated : e)));
    logAudit('Expenses', 'Expense Updated', `Updated ${id}: ${updated.category} ₹${amt.toLocaleString('en-IN')}`);
    addToast(`Expense ${id} updated`, 'success');
    return updated;
  };

  const deleteExpense = async (id) => {
    const target = expenses.find((e) => e.id === id);
    if (!target) return false;
    if (backendConnected) {
      try {
        await api.delete(`/expenses/${id}`, { actor: actorPayload });
        setExpenses((prev) => prev.filter((e) => e.id !== id));
        logAudit('Expenses', 'Expense Deleted', `Deleted ${id} (${target.category})`);
        addToast(`Deleted expense ${id}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete expense');
        return false;
      }
    }

    setExpenses((prev) => prev.filter((e) => e.id !== id));
    logAudit('Expenses', 'Expense Deleted', `Deleted ${id} (${target.category})`);
    addToast(`Deleted expense ${id}`, 'info');
    return true;
  };

  // Cash Expense Management (Incoming / Outgoing separate register)
  const addCashExpense = async (payload) => {
    const amt = Number(payload.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast('Amount must be greater than zero.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/cash-expenses', { ...payload, actor: actorPayload });
        if (!item) return null;
        setCashExpenses((prev) => upsertById(prev, item, true));
        logAudit('Expenses', `Cash ${item.entryType} Recorded`, `${item.id}: ${item.paymentType} ₹${Number(item.amount).toLocaleString('en-IN')}`);
        addToast(`Cash ${item.entryType.toLowerCase()} entry saved (${item.id})`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save cash entry');
        return null;
      }
    }

    const id = nextCode('CSH-', cashExpenses, 'id');
    const item = {
      id,
      date: payload.date || todayISO(),
      entryType: payload.entryType || 'Incoming',
      sourceName: String(payload.sourceName || '').trim(),
      personName: String(payload.personName || '').trim(),
      reason: String(payload.reason || '').trim(),
      paymentType: payload.paymentType || 'Cash',
      amount: amt
    };
    setCashExpenses((prev) => [item, ...prev]);
    logAudit('Expenses', `Cash ${item.entryType} Recorded`, `${id}: ${item.paymentType} ₹${amt.toLocaleString('en-IN')}`);
    addToast(`Cash ${item.entryType.toLowerCase()} entry saved (${id})`, 'success');
    return item;
  };

  const updateCashExpense = async (id, payload) => {
    const existing = cashExpenses.find((c) => c.id === id);
    if (!existing) return null;
    const amt = Number(payload.amount ?? existing.amount ?? 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast('Amount must be greater than zero.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.put(`/cash-expenses/${id}`, { ...payload, amount: amt, actor: actorPayload });
        if (!item) return null;
        setCashExpenses((prev) => prev.map((c) => (c.id === id ? item : c)));
        logAudit('Expenses', 'Cash Entry Updated', `Updated ${id}: ${item.entryType} ${item.paymentType} ₹${Number(item.amount).toLocaleString('en-IN')}`);
        addToast(`Cash entry ${id} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update cash entry');
        return null;
      }
    }

    const updated = { ...existing, ...payload, amount: amt };
    setCashExpenses((prev) => prev.map((c) => (c.id === id ? updated : c)));
    logAudit('Expenses', 'Cash Entry Updated', `Updated ${id}: ${updated.entryType} ${updated.paymentType} ₹${amt.toLocaleString('en-IN')}`);
    addToast(`Cash entry ${id} updated`, 'success');
    return updated;
  };

  const deleteCashExpense = async (id) => {
    const target = cashExpenses.find((c) => c.id === id);
    if (!target) return false;
    if (backendConnected) {
      try {
        await api.delete(`/cash-expenses/${id}`, { actor: actorPayload });
        setCashExpenses((prev) => prev.filter((c) => c.id !== id));
        logAudit('Expenses', 'Cash Entry Deleted', `Deleted ${id}`);
        addToast(`Deleted cash entry ${id}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete cash entry');
        return false;
      }
    }

    setCashExpenses((prev) => prev.filter((c) => c.id !== id));
    logAudit('Expenses', 'Cash Entry Deleted', `Deleted ${id}`);
    addToast(`Deleted cash entry ${id}`, 'info');
    return true;
  };

  // Suppliers & Purchase Orders
  const addSupplier = async (payload) => {
    if (!String(payload.name || '').trim()) {
      addToast('Supplier Name is required.', 'warning');
      return null;
    }
    if (!isValidPhone10(payload.phone, true)) {
      addToast('Supplier phone number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (!isValidEmail(payload.email, false)) {
      addToast('Please enter a valid supplier email address.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/suppliers', { ...payload, actor: actorPayload });
        if (!item) return null;
        setSuppliers((prev) => upsertById(prev, item, false));
        logAudit('Suppliers', 'Supplier Added', `Registered supplier ${item.name}`);
        addToast(`Supplier ${item.name} added`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save supplier');
        return null;
      }
    }

    const id = nextCode('SUP-', suppliers, 'id');
    const sup = { id, outstandingBalance: 0, ...payload };
    setSuppliers((prev) => [...prev, sup]);
    logAudit('Suppliers', 'Supplier Added', `Registered supplier ${payload.name}`);
    addToast(`Supplier ${payload.name} added`, 'success');
    return sup;
  };

  const updateSupplier = async (id, updates) => {
    if (updates.name !== undefined && !String(updates.name || '').trim()) {
      addToast('Supplier Name is required.', 'warning');
      return null;
    }
    if (updates.phone !== undefined && !isValidPhone10(updates.phone, true)) {
      addToast('Supplier phone number must be exactly 10 digits.', 'warning');
      return null;
    }
    if (updates.email !== undefined && !isValidEmail(updates.email, false)) {
      addToast('Please enter a valid supplier email address.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.put(`/suppliers/${id}`, { ...updates, actor: actorPayload });
        if (item) {
          setSuppliers((prev) => prev.map((s) => (s.id === id ? item : s)));
        }
        logAudit('Suppliers', 'Supplier Updated', `Updated supplier ${updates.name || id}`);
        addToast('Supplier details updated', 'success');
        return item || true;
      } catch (e) {
        syncError(e, 'Failed to update supplier');
        return null;
      }
    }

    setSuppliers((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)));
    logAudit('Suppliers', 'Supplier Updated', `Updated supplier ${updates.name || id}`);
    addToast('Supplier details updated', 'success');
    return true;
  };

  const verifyGstin = async (gstin, { refresh = false } = {}) => {
    const clean = String(gstin ?? '').trim().toUpperCase();
    if (!backendConnected) {
      throw new Error('Backend server is offline. Connect to Node/PostgreSQL API to verify GSTIN.');
    }
    const qs = refresh ? '?refresh=true' : '';
    const res = await api.get(`/gst/verify/${encodeURIComponent(clean)}${qs}`, 20000);
    return res;
  };

  const addPurchaseOrder = async (payload) => {
    if (backendConnected) {
      try {
        const { item, createdSupplier } = await api.post('/purchase-orders', { ...payload, actor: actorPayload });
        if (!item) return null;
        if (createdSupplier) {
          setSuppliers((prev) => upsertById(prev, createdSupplier, false));
        }
        setPurchaseOrders((prev) => upsertById(prev, item, true));
        logAudit('Suppliers', 'PO Issued', `Issued ${item.poNumber} for ${item.itemName}`);
        addToast(`Purchase Order ${item.poNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create purchase order');
        return null;
      }
    }

    let supplierId = payload.supplierId || '';
    let supplierName = String(payload.supplierName || '').trim();
    if (!supplierId && supplierName) {
      const existing = suppliers.find((s) => s.name.trim().toLowerCase() === supplierName.toLowerCase());
      if (existing) {
        supplierId = existing.id;
        supplierName = existing.name;
      } else {
        const supId = nextCode('SUP-', suppliers, 'id');
        const newSup = {
          id: supId,
          name: supplierName,
          contactPerson: '',
          phone: '',
          email: '',
          gstNumber: '',
          address: '',
          materialsSupplied: '',
          outstandingBalance: 0
        };
        setSuppliers((prev) => [...prev, newSup]);
        supplierId = supId;
      }
    }
    const items = Array.isArray(payload.items) && payload.items.length > 0
      ? payload.items
      : [{ materialId: payload.materialId || '', itemName: payload.itemName, quantity: Number(payload.quantity || 1), unitPrice: Number(payload.unitPrice || 0) }];
    const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const totalValue = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    const first = items[0];
    const summaryItemName = items.length === 1 ? first.itemName : `${first.itemName} + ${items.length - 1} more`;
    const poNumber = nextCode('PO-2026-', purchaseOrders, 'poNumber');
    const po = {
      id: poNumber,
      poNumber,
      date: todayISO(),
      status: 'Ordered',
      supplierId,
      supplierName,
      materialId: first.materialId || '',
      itemName: summaryItemName,
      quantity: totalQty,
      unitPrice: totalQty > 0 ? Math.round((totalValue / totalQty) * 100) / 100 : 0,
      items
    };
    setPurchaseOrders((prev) => [po, ...prev]);
    logAudit('Suppliers', 'PO Issued', `Issued ${poNumber} for ${po.itemName}`);
    addToast(`Purchase Order ${poNumber} created`, 'success');
    return po;
  };

  const updatePurchaseOrder = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item, createdSupplier, updatedSuppliers, updatedMaterials } = await api.put(
          `/purchase-orders/${id}`,
          { ...payload, actor: actorPayload }
        );
        if (!item) return null;
        if (createdSupplier) {
          setSuppliers((prev) => upsertById(prev, createdSupplier, false));
        }
        if (Array.isArray(updatedSuppliers) && updatedSuppliers.length > 0) {
          setSuppliers((prev) => prev.map((s) => updatedSuppliers.find((u) => u.id === s.id) || s));
        }
        if (Array.isArray(updatedMaterials) && updatedMaterials.length > 0) {
          setMaterials((prev) => prev.map((m) => updatedMaterials.find((u) => u.id === m.id) || m));
        }
        setPurchaseOrders((prev) => prev.map((p) => (p.id === id ? item : p)));
        logAudit('Suppliers', 'PO Updated', `Updated ${item.poNumber} (${item.itemName})`);
        addToast(`Purchase Order ${item.poNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update purchase order');
        return null;
      }
    }

    const existing = purchaseOrders.find((p) => p.id === id);
    if (!existing) return null;
    let supplierId = payload.supplierId || '';
    let supplierName = String(payload.supplierName || '').trim();
    if (!supplierId && supplierName) {
      const match = suppliers.find((s) => s.name.trim().toLowerCase() === supplierName.toLowerCase());
      if (match) {
        supplierId = match.id;
        supplierName = match.name;
      } else {
        const supId = nextCode('SUP-', suppliers, 'id');
        const newSup = {
          id: supId,
          name: supplierName,
          contactPerson: '',
          phone: '',
          email: '',
          gstNumber: '',
          address: '',
          materialsSupplied: '',
          outstandingBalance: 0
        };
        setSuppliers((prev) => [...prev, newSup]);
        supplierId = supId;
      }
    }
    const items = Array.isArray(payload.items) && payload.items.length > 0
      ? payload.items
      : [{ materialId: payload.materialId || '', itemName: payload.itemName, quantity: Number(payload.quantity || 1), unitPrice: Number(payload.unitPrice || 0) }];
    const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const totalValue = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    const first = items[0];
    const summaryItemName = items.length === 1 ? first.itemName : `${first.itemName} + ${items.length - 1} more`;
    const updated = {
      ...existing,
      supplierId,
      supplierName,
      materialId: first.materialId || '',
      itemName: summaryItemName,
      quantity: totalQty,
      unitPrice: totalQty > 0 ? Math.round((totalValue / totalQty) * 100) / 100 : 0,
      items
    };

    if (existing.status === 'Received') {
      const oldItems = Array.isArray(existing.items) && existing.items.length > 0
        ? existing.items
        : [{ materialId: existing.materialId, itemName: existing.itemName, quantity: Number(existing.quantity), unitPrice: Number(existing.unitPrice) }];
      const oldTotal = oldItems.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
      setSuppliers((prev) =>
        prev.map((s) => {
          if (existing.supplierId === supplierId && s.id === supplierId) {
            return { ...s, outstandingBalance: Math.max(0, s.outstandingBalance + (totalValue - oldTotal)) };
          }
          if (s.id === existing.supplierId) {
            return { ...s, outstandingBalance: Math.max(0, s.outstandingBalance - oldTotal) };
          }
          if (s.id === supplierId) {
            return { ...s, outstandingBalance: s.outstandingBalance + totalValue };
          }
          return s;
        })
      );
      const deltaByMat = {};
      oldItems.forEach((it) => {
        if (it.materialId) deltaByMat[it.materialId] = (deltaByMat[it.materialId] || 0) - Number(it.quantity || 0);
      });
      items.forEach((it) => {
        if (it.materialId) deltaByMat[it.materialId] = (deltaByMat[it.materialId] || 0) + Number(it.quantity || 0);
      });
      setMaterials((prev) =>
        prev.map((m) => (deltaByMat[m.id] ? { ...m, stockQty: Math.max(0, m.stockQty + deltaByMat[m.id]) } : m))
      );
    }

    setPurchaseOrders((prev) => prev.map((p) => (p.id === id ? updated : p)));
    logAudit('Suppliers', 'PO Updated', `Updated ${existing.poNumber} (${summaryItemName})`);
    addToast(`Purchase Order ${existing.poNumber} updated`, 'success');
    return updated;
  };

  const receivePurchaseOrder = async (poId) => {
    const po = purchaseOrders.find((p) => p.id === poId);
    if (!po || po.status === 'Received') return null;

    if (backendConnected) {
      try {
        const { po: updatedPo, supplier, stockTx, updatedMaterial, stockTxs, updatedMaterials } = await api.post(
          `/purchase-orders/${poId}/receive`,
          { actor: actorPayload }
        );
        if (updatedPo) {
          setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? updatedPo : p)));
        }
        if (supplier) {
          setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? supplier : s)));
        }
        const txList = Array.isArray(stockTxs) && stockTxs.length > 0 ? stockTxs : stockTx ? [stockTx] : [];
        if (txList.length > 0) {
          setStockTransactions((prev) => {
            let next = prev;
            for (const tx of txList) next = upsertById(next, tx, true);
            return next;
          });
        }
        const matList = Array.isArray(updatedMaterials) && updatedMaterials.length > 0
          ? updatedMaterials
          : updatedMaterial ? [updatedMaterial] : [];
        if (matList.length > 0) {
          setMaterials((prev) => prev.map((m) => matList.find((u) => u.id === m.id) || m));
        }
        logAudit('Suppliers', 'PO Received', `Received ${po.poNumber}; updated supplier balance`);
        addToast(`${po.poNumber} marked Received`, 'success');
        return updatedPo;
      } catch (e) {
        syncError(e, 'Failed to receive purchase order');
        return null;
      }
    }

    setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? { ...p, status: 'Received' } : p)));
    const itemsList = Array.isArray(po.items) && po.items.length > 0
      ? po.items
      : [{ materialId: po.materialId, itemName: po.itemName, quantity: Number(po.quantity), unitPrice: Number(po.unitPrice) }];
    const poTotal = itemsList.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    setSuppliers((prev) =>
      prev.map((s) => (s.id === po.supplierId ? { ...s, outstandingBalance: s.outstandingBalance + poTotal } : s))
    );
    const newTxs = [];
    const qtyByMat = {};
    for (const line of itemsList) {
      if (!line.materialId) continue;
      const mat = materials.find((m) => m.id === line.materialId);
      if (mat) {
        const qty = Number(line.quantity || 0);
        qtyByMat[line.materialId] = (qtyByMat[line.materialId] || 0) + qty;
        const txId = nextCode('STK-', [...newTxs, ...stockTransactions], 'id');
        newTxs.unshift({
          id: txId,
          date: todayISO(),
          type: 'Inward',
          materialId: line.materialId,
          jobId: '',
          quantity: qty,
          scrapQty: 0,
          unitCost: mat.purchasePrice,
          reference: po.poNumber,
          notes: `Received against ${po.poNumber}`
        });
      }
    }
    if (newTxs.length > 0) {
      setStockTransactions((prev) => [...newTxs, ...prev]);
      setMaterials((prev) =>
        prev.map((m) => (qtyByMat[m.id] ? { ...m, stockQty: m.stockQty + qtyByMat[m.id] } : m))
      );
    }
    logAudit('Suppliers', 'PO Received', `Received ${po.poNumber}; updated supplier balance`);
    addToast(`${po.poNumber} marked Received`, 'success');
    return true;
  };

  const paySupplier = async (supplierId, amount) => {
    const amt = Number(amount || 0);
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast('Payment amount must be greater than zero.', 'warning');
      return null;
    }
    if (sup && amt > Number(sup.outstandingBalance || 0)) {
      addToast('Payment amount cannot exceed supplier payable balance.', 'warning');
      return null;
    }

    if (backendConnected) {
      try {
        const { supplier, expense } = await api.post(`/suppliers/${supplierId}/pay`, {
          amount: amt,
          actor: actorPayload
        });
        if (supplier) {
          setSuppliers((prev) => prev.map((s) => (s.id === supplierId ? supplier : s)));
        }
        if (expense) {
          setExpenses((prev) => upsertById(prev, expense, true));
        }
        logAudit('Suppliers', 'Supplier Payment', `Paid ₹${amt.toLocaleString('en-IN')} to ${sup?.name || supplierId}`);
        addToast(`Supplier payment of ₹${amt.toLocaleString('en-IN')} recorded`, 'success');
        return supplier || true;
      } catch (e) {
        syncError(e, 'Failed to record supplier payment');
        return null;
      }
    }

    setSuppliers((prev) =>
      prev.map((s) => (s.id === supplierId ? { ...s, outstandingBalance: Math.max(0, s.outstandingBalance - amt) } : s))
    );
    const expId = nextCode('EXP-', expenses, 'id');
    setExpenses((prev) => [
      {
        id: expId,
        date: todayISO(),
        category: 'Material & Equipment Purchase',
        description: `Supplier Payment - ${sup?.name || supplierId}`,
        amount: amt,
        vendor: sup?.name || supplierId,
        jobId: ''
      },
      ...prev
    ]);
    logAudit('Suppliers', 'Supplier Payment', `Paid ₹${amt.toLocaleString('en-IN')} to ${sup?.name || supplierId}`);
    addToast(`Supplier payment of ₹${amt.toLocaleString('en-IN')} recorded`, 'success');
    return true;
  };

  const addSupplierInvoice = async (payload) => {
    const cleanItems = Array.isArray(payload.items) ? payload.items : [];
    if (cleanItems.length === 0) {
      addToast('Please add at least one invoice line item.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/supplier-invoices', { ...payload, actor: actorPayload });
        if (!item) return null;
        setSupplierInvoices((prev) => upsertById(prev, item, true));
        logAudit('Suppliers', 'Supplier Invoice Created', `Created ${item.invoiceNumber}`);
        addToast(`Supplier invoice ${item.invoiceNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create supplier invoice');
        return null;
      }
    }

    const invoiceNumber = nextCode('SINV-2026-', supplierInvoices, 'invoiceNumber');
    const taxable = cleanItems.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
    const gst = computeGstSplit(taxable, payload.placeOfSupply || 'Gujarat', payload.gstRate, payload.applyRoundOff);
    const paidAmount = payload.status === 'Paid' ? gst.grandTotal : 0;
    const item = {
      id: invoiceNumber,
      invoiceNumber,
      date: todayISO(),
      ...payload,
      paidAmount,
      items: cleanItems
    };
    setSupplierInvoices((prev) => [item, ...prev]);
    logAudit('Suppliers', 'Supplier Invoice Created', `Created ${invoiceNumber}`);
    addToast(`Supplier invoice ${invoiceNumber} created`, 'success');
    return item;
  };

  const updateSupplierInvoice = async (id, payload) => {
    const existing = supplierInvoices.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.put(`/supplier-invoices/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setSupplierInvoices((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('Suppliers', 'Supplier Invoice Updated', `Updated ${item.invoiceNumber}`);
        addToast(`Supplier invoice ${item.invoiceNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update supplier invoice');
        return null;
      }
    }

    const updated = { ...existing, ...payload };
    setSupplierInvoices((prev) => prev.map((x) => (x.id === id ? updated : x)));
    logAudit('Suppliers', 'Supplier Invoice Updated', `Updated ${existing.invoiceNumber}`);
    addToast(`Supplier invoice ${existing.invoiceNumber} updated`, 'success');
    return updated;
  };

  const updateSupplierInvoiceStatus = async (id, status) => {
    const existing = supplierInvoices.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/supplier-invoices/${id}/status`, { status, actor: actorPayload });
        if (!item) return null;
        setSupplierInvoices((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('Suppliers', 'Supplier Invoice Status', `${item.invoiceNumber} marked ${status}`);
        addToast(`${item.invoiceNumber} marked ${status}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update invoice status');
        return null;
      }
    }

    const items = Array.isArray(existing.items) ? existing.items : [];
    const taxable = items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
    const gst = computeGstSplit(taxable, existing.placeOfSupply || 'Gujarat', existing.gstRate, existing.applyRoundOff);
    const paidAmount = status === 'Paid' ? gst.grandTotal : 0;
    const updated = { ...existing, status, paidAmount };
    setSupplierInvoices((prev) => prev.map((x) => (x.id === id ? updated : x)));
    addToast(`${existing.invoiceNumber} marked ${status}`, 'success');
    return updated;
  };

  const deleteSupplierInvoice = async (id) => {
    const target = supplierInvoices.find((x) => x.id === id);
    if (!target) return false;
    if (backendConnected) {
      try {
        await api.delete(`/supplier-invoices/${id}`, { actor: actorPayload });
        setSupplierInvoices((prev) => prev.filter((x) => x.id !== id));
        logAudit('Suppliers', 'Supplier Invoice Deleted', `Deleted ${target.invoiceNumber}`);
        addToast(`Deleted invoice ${target.invoiceNumber}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete supplier invoice');
        return false;
      }
    }

    setSupplierInvoices((prev) => prev.filter((x) => x.id !== id));
    logAudit('Suppliers', 'Supplier Invoice Deleted', `Deleted ${target.invoiceNumber}`);
    addToast(`Deleted invoice ${target.invoiceNumber}`, 'info');
    return true;
  };

  // Service Invoices (AMC & Service Contract Invoices)
  const addServiceInvoice = async (payload) => {
    const cleanItems = Array.isArray(payload.items) ? payload.items : [];
    if (cleanItems.length === 0) {
      addToast('Please add at least one machine / service line item.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/service-invoices', { ...payload, actor: actorPayload });
        if (!item) return null;
        setServiceInvoices((prev) => upsertById(prev, item, true));
        logAudit('AMC & Service', 'Service Invoice Created', `Created ${item.invoiceNumber}`);
        addToast(`Service invoice ${item.invoiceNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create service invoice');
        return null;
      }
    }

    const invoiceNumber = nextCode('SRV-INV-2026-', serviceInvoices, 'invoiceNumber');
    const item = {
      id: invoiceNumber,
      invoiceNumber,
      date: payload.date || todayISO(),
      ...payload,
      items: cleanItems
    };
    setServiceInvoices((prev) => [item, ...prev]);
    logAudit('AMC & Service', 'Service Invoice Created', `Created ${invoiceNumber}`);
    addToast(`Service invoice ${invoiceNumber} created`, 'success');
    return item;
  };

  const updateServiceInvoice = async (id, payload) => {
    const existing = serviceInvoices.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.put(`/service-invoices/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setServiceInvoices((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('AMC & Service', 'Service Invoice Updated', `Updated ${item.invoiceNumber}`);
        addToast(`Service invoice ${item.invoiceNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update service invoice');
        return null;
      }
    }

    const updated = { ...existing, ...payload };
    setServiceInvoices((prev) => prev.map((x) => (x.id === id ? updated : x)));
    logAudit('AMC & Service', 'Service Invoice Updated', `Updated ${existing.invoiceNumber}`);
    addToast(`Service invoice ${existing.invoiceNumber} updated`, 'success');
    return updated;
  };

  const updateServiceInvoiceStatus = async (id, status) => {
    const existing = serviceInvoices.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/service-invoices/${id}/status`, { status, actor: actorPayload });
        if (!item) return null;
        setServiceInvoices((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('AMC & Service', 'Service Invoice Status', `${item.invoiceNumber} marked ${status}`);
        addToast(`${item.invoiceNumber} marked ${status}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update service invoice status');
        return null;
      }
    }

    const updated = { ...existing, status };
    setServiceInvoices((prev) => prev.map((x) => (x.id === id ? updated : x)));
    addToast(`${existing.invoiceNumber} marked ${status}`, 'success');
    return updated;
  };

  const deleteServiceInvoice = async (id) => {
    const target = serviceInvoices.find((x) => x.id === id);
    if (!target) return false;
    if (backendConnected) {
      try {
        await api.delete(`/service-invoices/${id}`, { actor: actorPayload });
        setServiceInvoices((prev) => prev.filter((x) => x.id !== id));
        logAudit('AMC & Service', 'Service Invoice Deleted', `Deleted ${target.invoiceNumber}`);
        addToast(`Deleted service invoice ${target.invoiceNumber}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete service invoice');
        return false;
      }
    }

    setServiceInvoices((prev) => prev.filter((x) => x.id !== id));
    logAudit('AMC & Service', 'Service Invoice Deleted', `Deleted ${target.invoiceNumber}`);
    addToast(`Deleted service invoice ${target.invoiceNumber}`, 'info');
    return true;
  };

  // E-Way Bills
  const addEwayBill = async (payload) => {
    const cleanItems = Array.isArray(payload.items) ? payload.items : [];
    if (cleanItems.length === 0) {
      addToast('Add at least one consignment item.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item } = await api.post('/eway-bills', { ...payload, actor: actorPayload });
        if (!item) return null;
        setEwayBills((prev) => upsertById(prev, item, true));
        logAudit('Billing', 'E-Way Bill Created', `Created ${item.ewbNumber}`);
        addToast(`E-Way Bill ${item.ewbNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create E-Way Bill');
        return null;
      }
    }

    const ewbNumber = nextCode('EWB-2026-', ewayBills, 'ewbNumber');
    const item = {
      id: ewbNumber,
      ewbNumber,
      date: payload.date || todayISO(),
      ...payload,
      items: cleanItems
    };
    setEwayBills((prev) => [item, ...prev]);
    logAudit('Billing', 'E-Way Bill Created', `Created ${ewbNumber}`);
    addToast(`E-Way Bill ${ewbNumber} created`, 'success');
    return item;
  };

  const updateEwayBill = async (id, payload) => {
    const existing = ewayBills.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.put(`/eway-bills/${id}`, { ...payload, actor: actorPayload });
        if (!item) return null;
        setEwayBills((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('Billing', 'E-Way Bill Updated', `Updated ${item.ewbNumber}`);
        addToast(`E-Way Bill ${item.ewbNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update E-Way Bill');
        return null;
      }
    }

    const updated = { ...existing, ...payload };
    setEwayBills((prev) => prev.map((x) => (x.id === id ? updated : x)));
    logAudit('Billing', 'E-Way Bill Updated', `Updated ${existing.ewbNumber}`);
    addToast(`E-Way Bill ${existing.ewbNumber} updated`, 'success');
    return updated;
  };

  const updateEwayBillStatus = async (id, status) => {
    const existing = ewayBills.find((x) => x.id === id);
    if (!existing) return null;
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/eway-bills/${id}/status`, { status, actor: actorPayload });
        if (!item) return null;
        setEwayBills((prev) => prev.map((x) => (x.id === id ? item : x)));
        logAudit('Billing', 'E-Way Bill Status', `${item.ewbNumber} marked ${status}`);
        addToast(`${item.ewbNumber} marked ${status}`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update E-Way Bill status');
        return null;
      }
    }

    const updated = { ...existing, status };
    setEwayBills((prev) => prev.map((x) => (x.id === id ? updated : x)));
    addToast(`${existing.ewbNumber} marked ${status}`, 'success');
    return updated;
  };

  const deleteEwayBill = async (id) => {
    const target = ewayBills.find((x) => x.id === id);
    if (!target) return false;
    if (backendConnected) {
      try {
        await api.delete(`/eway-bills/${id}`, { actor: actorPayload });
        setEwayBills((prev) => prev.filter((x) => x.id !== id));
        logAudit('Billing', 'E-Way Bill Deleted', `Deleted ${target.ewbNumber}`);
        addToast(`Deleted E-Way Bill ${target.ewbNumber}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete E-Way Bill');
        return false;
      }
    }

    setEwayBills((prev) => prev.filter((x) => x.id !== id));
    logAudit('Billing', 'E-Way Bill Deleted', `Deleted ${target.ewbNumber}`);
    addToast(`Deleted E-Way Bill ${target.ewbNumber}`, 'info');
    return true;
  };

  // Dispatch
  const addDispatch = async (payload) => {
    const itemList = Array.isArray(payload.items) ? payload.items : [];
    const qty =
      itemList.length > 0
        ? itemList.reduce((sum, it) => sum + Number(it.qty || 0), 0)
        : Number(payload.dispatchQty || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      addToast('Dispatch quantity must be greater than zero.', 'warning');
      return null;
    }
    if (backendConnected) {
      try {
        const { item, updatedJob } = await api.post('/dispatches', { ...payload, dispatchQty: qty, actor: actorPayload });
        if (!item) return null;
        setDispatches((prev) => upsertById(prev, item, true));
        if (updatedJob) {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }
        logAudit('Dispatch', 'Dispatched', `${item.dispatchNumber} for ${payload.jobId} (${qty} Units)`);
        addToast(`Site Dispatch ${item.dispatchNumber} recorded`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to record site dispatch');
        return null;
      }
    }

    const dispatchNumber = nextCode('DC-2026-', dispatches, 'dispatchNumber');
    const challanNumber = nextCode('CHLN-2026-', dispatches, 'challanNumber');
    const matchedJob = jobs.find((j) => j.id === payload.jobId || j.jobNumber === payload.jobId);
    const rec = {
      id: dispatchNumber,
      dispatchNumber,
      challanNumber,
      date: todayISO(),
      ...payload,
      items: itemList,
      dispatchQty: qty,
      jobId: matchedJob ? matchedJob.id : payload.jobId,
      jobReference: matchedJob ? '' : payload.jobId
    };
    setDispatches((prev) => [rec, ...prev]);
    if (matchedJob) {
      setJobs((prev) => prev.map((j) => (j.id === matchedJob.id ? { ...j, status: 'Dispatched' } : j)));
    }
    logAudit('Dispatch', 'Dispatched', `${dispatchNumber} for ${payload.jobId} (${qty} Units)`);
    addToast(`Site Dispatch ${dispatchNumber} recorded`, 'success');
    return rec;
  };

  const updateDispatch = async (id, payload) => {
    const existing = dispatches.find((d) => d.id === id);
    if (!existing) return null;
    const hasItems = Array.isArray(payload.items);
    const itemList = hasItems ? payload.items : Array.isArray(existing.items) ? existing.items : [];
    const qty =
      itemList.length > 0
        ? itemList.reduce((sum, it) => sum + Number(it.qty || 0), 0)
        : Number(payload.dispatchQty ?? existing.dispatchQty ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      addToast('Dispatch quantity must be greater than zero.', 'warning');
      return null;
    }

    if (backendConnected) {
      try {
        const { item, updatedJob } = await api.put(`/dispatches/${id}`, { ...payload, dispatchQty: qty, actor: actorPayload });
        if (!item) return null;
        setDispatches((prev) => prev.map((d) => (d.id === id ? item : d)));
        if (updatedJob) {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }
        logAudit('Dispatch', 'Challan Updated', `Updated ${item.challanNumber} (${payload.jobId})`);
        addToast(`Challan ${item.challanNumber} updated`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update challan');
        return null;
      }
    }

    const matchedJob = jobs.find((j) => j.id === payload.jobId || j.jobNumber === payload.jobId);
    const updated = {
      ...existing,
      ...payload,
      items: itemList,
      dispatchQty: qty,
      jobId: matchedJob ? matchedJob.id : payload.jobId,
      jobReference: matchedJob ? '' : payload.jobId
    };
    setDispatches((prev) => prev.map((d) => (d.id === id ? updated : d)));
    if (matchedJob) {
      setJobs((prev) => prev.map((j) => (j.id === matchedJob.id ? { ...j, status: 'Dispatched' } : j)));
    }
    logAudit('Dispatch', 'Challan Updated', `Updated ${existing.challanNumber} (${payload.jobId})`);
    addToast(`Challan ${existing.challanNumber} updated`, 'success');
    return updated;
  };

  const deleteDispatch = async (id) => {
    const target = dispatches.find((d) => d.id === id);
    if (!target) return false;

    if (backendConnected) {
      try {
        await api.delete(`/dispatches/${id}`, { actor: actorPayload });
        setDispatches((prev) => prev.filter((d) => d.id !== id));
        logAudit('Dispatch', 'Challan Deleted', `Deleted ${target.challanNumber || id}`);
        addToast(`Deleted challan ${target.challanNumber || id}`, 'info');
        return true;
      } catch (e) {
        syncError(e, 'Failed to delete challan');
        return false;
      }
    }

    setDispatches((prev) => prev.filter((d) => d.id !== id));
    logAudit('Dispatch', 'Challan Deleted', `Deleted ${target.challanNumber || id}`);
    addToast(`Deleted challan ${target.challanNumber || id}`, 'info');
    return true;
  };

  // ── Material Request & Non-Priced Purchase Order Procurement ──────────────
  const fetchAssignedProjectsForMr = async ({ allAssigned = false } = {}) => {
    if (backendConnected) {
      try {
        const res = await api.get(`/material-requests/assigned-projects${allAssigned ? '?allAssigned=1' : ''}`);
        return Array.isArray(res?.projects) ? res.projects : [];
      } catch (e) {
        syncError(e, 'Failed to load assigned projects');
        return [];
      }
    }
    const uid = currentUser?.id;
    const uname = String(currentUser?.name || '').trim().toLowerCase();
    const ulogin = String(currentUser?.username || '').trim().toLowerCase();
    const isOperator = currentUser?.roleId === 'role-operator';
    return jobs
      .filter((j) => !['Cancelled', 'Closed'].includes(j.status))
      .filter((j) => {
        if (!isOperator && allAssigned) return Boolean(String(j.assignedTechnician || '').trim());
        if (j.assignedTechnicianId && uid && j.assignedTechnicianId === uid) return true;
        const t = String(j.assignedTechnician || '').trim().toLowerCase();
        return t && ((uname && t === uname) || (ulogin && t === ulogin) || (uid && t === uid.toLowerCase()));
      })
      .map((j) => {
        const cust = customers.find((c) => c.id === j.customerId);
        return {
          jobId: j.id,
          jobNumber: j.jobNumber,
          projectName: j.partName,
          projectLocation: j.siteLocation || cust?.address || cust?.state || 'Site Location Pending',
          customerName: cust?.companyName || '',
          assignedTechnician: j.assignedTechnician || currentUser?.name || '',
          assignedTechnicianId: j.assignedTechnicianId || currentUser?.id || '',
          status: j.status,
          requestDate: todayISO()
        };
      });
  };

  const submitMaterialRequest = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/material-requests', { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`Material Request ${item.requestNumber} submitted for Admin review`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to submit Material Request');
        return null;
      }
    }
    addToast('Backend database connection is required to submit Material Requests.', 'error');
    return null;
  };

  const updateMaterialRequestStatus = async (id, status, remarks = '') => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/material-requests/${id}/status`, { status, remarks, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        addToast(`${id} marked ${status}`, 'info');
        return item;
      } catch (e) {
        syncError(e, 'Failed to update Material Request status');
        return null;
      }
    }
    return null;
  };

  const reviewMaterialRequest = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post(`/material-requests/${id}/review`, { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`${item.requestNumber} review saved (${item.status})`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to save Material Request review');
        return null;
      }
    }
    return null;
  };

  const addVendor = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/procurement/vendors', { ...payload, actor: actorPayload });
        if (item) {
          setVendors((prev) => upsertById(prev, item));
          addToast(`Vendor "${item.vendorName}" added`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to add vendor');
        return null;
      }
    }
    return null;
  };

  const updateVendor = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.put(`/procurement/vendors/${id}`, { ...payload, actor: actorPayload });
        if (item) {
          setVendors((prev) => prev.map((v) => (v.id === id ? item : v)));
          addToast(`Vendor "${item.vendorName}" updated`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to update vendor');
        return null;
      }
    }
    return null;
  };

  const toggleVendorStatus = async (id, nextStatus) => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/procurement/vendors/${id}/status`, { status: nextStatus, actor: actorPayload });
        if (item) {
          setVendors((prev) => prev.map((v) => (v.id === id ? item : v)));
          addToast(`Vendor "${item.vendorName}" is now ${item.status}`, 'info');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to change vendor status');
        return null;
      }
    }
    return null;
  };

  const createProcurementPo = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/procurement/purchase-orders', { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`Purchase Order ${item.poNumber} generated for ${item.vendorName}`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to generate Purchase Order');
        return null;
      }
    }
    return null;
  };

  const updateProcurementPo = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.put(`/procurement/purchase-orders/${id}`, { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`Purchase Order ${item.poNumber} updated`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to update Purchase Order');
        return null;
      }
    }
    return null;
  };

  const sendProcurementPo = async (id, payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post(`/procurement/purchase-orders/${id}/send`, { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`Purchase Order ${item.poNumber} marked Sent to Vendor`, 'success');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to send Purchase Order');
        return null;
      }
    }
    return null;
  };

  const updateProcurementPoStatus = async (id, status, remarks = '') => {
    if (backendConnected) {
      try {
        const { item } = await api.patch(`/procurement/purchase-orders/${id}/status`, {
          status,
          remarks,
          actor: actorPayload
        });
        await refreshFromBackend({ silent: true });
        if (item) {
          addToast(`${item.poNumber} status updated to ${status}`, 'info');
        }
        return item;
      } catch (e) {
        syncError(e, 'Failed to update PO status');
        return null;
      }
    }
    return null;
  };

  const recordProcurementReceipt = async (poId, payload) => {
    if (backendConnected) {
      try {
        const res = await api.post(`/procurement/purchase-orders/${poId}/receipts`, { ...payload, actor: actorPayload });
        await refreshFromBackend({ silent: true });
        if (res?.item) {
          addToast(`Receipt ${res.receiptNumber} recorded (${res.item.status})`, 'success');
        }
        return res;
      } catch (e) {
        syncError(e, 'Failed to record material receipt');
        return null;
      }
    }
    return null;
  };

  const markProcurementNotificationRead = async (notifId) => {
    if (!backendConnected) return;
    try {
      await api.patch(`/procurement/notifications/${notifId}/read`, {});
      setProcurementNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, isRead: true } : n)));
    } catch {
      // ignore non-critical notification read errors
    }
  };

  const markAllProcurementNotificationsRead = async () => {
    if (!backendConnected) return;
    try {
      await api.patch('/procurement/notifications/read-all', {});
      setProcurementNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore non-critical notification read errors
    }
  };

  // ── Official Meta WhatsApp Cloud API Integration ────────────────────────────
  const fetchPoWhatsappHistory = useCallback(
    async (poId) => {
      if (!backendConnected || !poId) return [];
      try {
        const res = await api.get(`/whatsapp/po/${encodeURIComponent(poId)}/history`);
        const rows = Array.isArray(res?.history) ? res.history : [];
        setWhatsappMessages((prev) => {
          const withoutThisPo = prev.filter((m) => m.poId !== poId);
          return [...rows, ...withoutThisPo];
        });
        return rows;
      } catch {
        return [];
      }
    },
    [backendConnected]
  );

  const refreshWhatsappMessageStatus = useCallback(
    async (messageId) => {
      if (!backendConnected || !messageId) return null;
      try {
        const res = await api.get(`/whatsapp/message-status/${encodeURIComponent(messageId)}`);
        if (res?.message) {
          setWhatsappMessages((prev) => upsertById(prev, res.message, true));
          return res.message;
        }
        return null;
      } catch (e) {
        addToast(e?.message || 'Could not refresh WhatsApp message status', 'warning');
        return null;
      }
    },
    [backendConnected, addToast]
  );

  const sendPoViaWhatsapp = async (payload) => {
    if (!backendConnected) {
      return { ok: false, error: 'Backend server must be connected to dispatch WhatsApp POs.' };
    }
    try {
      const res = await api.post('/whatsapp/send-po', payload, 35000);
      if (res?.message) {
        setWhatsappMessages((prev) => upsertById(prev, res.message, true));
      }
      await refreshFromBackend({ silent: true });
      return {
        ok: true,
        duplicatePrevented: Boolean(res?.duplicatePrevented),
        message: res?.message || null
      };
    } catch (e) {
      if (payload?.poId) {
        await fetchPoWhatsappHistory(payload.poId);
      }
      return {
        ok: false,
        error: e?.message || 'Failed to send Purchase Order via WhatsApp Cloud API.'
      };
    }
  };

  const sendDocumentViaWhatsapp = async (payload) => {
    if (!backendConnected) {
      return { ok: false, error: 'Backend server must be connected to dispatch WhatsApp documents.' };
    }
    try {
      const res = await api.post('/whatsapp/send-document', payload, 40000);
      if (res?.message) {
        setWhatsappMessages((prev) => upsertById(prev, res.message, true));
      }
      return {
        ok: true,
        duplicatePrevented: Boolean(res?.duplicatePrevented),
        message: res?.message || null
      };
    } catch (e) {
      return {
        ok: false,
        error: e?.message || 'Failed to send document via WhatsApp Cloud API.'
      };
    }
  };

  const downloadBackendPoPdf = async (
    poId,
    poType = 'auto',
    filename = 'Purchase-Order.pdf',
    download = false
  ) => {
    try {
      const token = getAuthToken();
      const res = await fetch(
        `${api.baseUrl}/whatsapp/po-pdf/${encodeURIComponent(poId)}?poType=${encodeURIComponent(poType)}${download ? '&download=1' : ''}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to load PO PDF (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      return true;
    } catch (e) {
      addToast(e?.message || 'Could not retrieve Purchase Order PDF.', 'error');
      return false;
    }
  };

  // Live computed metrics & notifications
  const computed = useMemo(() => {
    const invoiceDetails = invoices.map((inv) => {
      const cust = customers.find((c) => c.id === inv.customerId);
      const taxable = getInvoiceTaxable(inv);
      const gst = computeGstSplit(taxable, cust?.state, inv.gstRate, inv.applyRoundOff);
      const balance = Math.max(0, Math.round((gst.grandTotal - (inv.paidAmount || 0)) * 100) / 100);
      return { ...inv, customer: cust, taxable, ...gst, balance };
    });

    const totalSales = invoiceDetails.reduce((sum, i) => sum + i.taxable, 0);
    const totalSalesWithGst = invoiceDetails.reduce((sum, i) => sum + i.grandTotal, 0);
    const outstandingPayments = invoiceDetails.reduce((sum, i) => sum + i.balance, 0);
    const supplierPayables = suppliers.reduce((sum, s) => sum + Number(s.outstandingBalance || 0), 0);
    const suppliersWithPayable = suppliers.filter((s) => Number(s.outstandingBalance || 0) > 0).length;
    const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const jobCostMap = {};
    jobs.forEach((j) => {
      const matCost = stockTransactions
        .filter((t) => t.jobId === j.id && t.type === 'Issue to Job')
        .reduce((s, t) => s + t.quantity * t.unitCost, 0);
      const toolCost = toolingLogs
        .filter((t) => t.jobId === j.id && t.type === 'Issue to Job')
        .reduce((s, t) => s + t.quantity * t.unitCost, 0);
      const directExp = expenses
        .filter((e) => e.jobId === j.id)
        .reduce((s, e) => s + Number(e.amount || 0), 0);
      const estimatedCost = j.quantity * (j.estimatedCostPerPiece || 0);
      const jobValue = j.quantity * (j.ratePerPiece || 0);
      const invoicedRevenue = invoiceDetails
        .filter((i) => i.jobId === j.id)
        .reduce((s, i) => s + i.taxable, 0);
      const actualCost = matCost + toolCost + directExp;
      jobCostMap[j.id] = {
        matCost,
        toolCost,
        directExp,
        actualCost,
        estimatedCost,
        jobValue,
        invoicedRevenue,
        estimatedProfit: jobValue - estimatedCost,
        actualProfit: (invoicedRevenue || jobValue) - actualCost
      };
    });

    const totalDirectCosts = Object.values(jobCostMap).reduce((s, c) => s + c.matCost + c.toolCost, 0);
    const grossProfit = totalSales - totalDirectCosts;
    const netProfit = totalSales - totalExpenses;

    const pendingJobs = jobs.filter((j) =>
      ['Enquiry', 'Site Survey', 'Quotation', 'PO Received', 'Material Pending'].includes(j.status)
    ).length;
    const runningJobs = jobs.filter((j) => ['Work in Progress', 'Testing & Commissioning'].includes(j.status)).length;
    const completedJobs = jobs.filter((j) => ['Completed', 'Dispatched', 'Closed'].includes(j.status)).length;
    const delayedJobsList = jobs.filter((j) => isJobDelayed(j));
    const delayedJobs = delayedJobsList.length;

    const materialStockValue = materials.reduce((s, m) => s + m.stockQty * m.purchasePrice, 0);
    const lowStockMaterials = materials.filter((m) => m.stockQty <= m.minStockLevel);
    const lowStockTooling = tooling.filter((t) => t.stockQty <= t.minStock);

    const activeAmcCount = amcContracts.filter((c) => c.status !== 'Expired').length;
    const amcTotalValue = amcContracts.reduce((s, c) => s + Number(c.annualValue || 0), 0);
    const amcHealthPct = amcContracts.length
      ? Math.round((amcContracts.filter((c) => c.status === 'Active').length / amcContracts.length) * 100)
      : 0;

    const currentMonthKey = todayISO().slice(0, 7);
    const currentMonthLabel = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const monthRevenue = invoiceDetails
      .filter((i) => (i.date || '').startsWith(currentMonthKey))
      .reduce((s, i) => s + i.taxable, 0);
    const monthExpense = expenses
      .filter((e) => (e.date || '').startsWith(currentMonthKey))
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    const monthlySeries = [
      ...INITIAL_MONTHLY_HISTORY,
      { month: `${currentMonthLabel}*`, revenue: monthRevenue, expense: monthExpense }
    ];

    const notifications = [
      ...procurementNotifications
        .filter((pn) => !pn.isRead)
        .map((pn) => ({
          id: `n-mr-${pn.id}`,
          notifId: pn.id,
          requestId: pn.requestId,
          severity: 'warning',
          title: `${pn.title} (${pn.materialCount} material${pn.materialCount === 1 ? '' : 's'})`,
          subtitle: `${pn.technicianName} · ${pn.projectName} (${pn.projectLocation}) · ${pn.submissionDate}`,
          targetPage: 'procurement'
        })),
      ...delayedJobsList.map((j) => ({
        id: `n-del-${j.id}`,
        severity: 'danger',
        title: `Delayed Project: ${j.jobNumber}`,
        subtitle: `${j.partName} (Due ${j.expectedDeliveryDate})`,
        targetPage: 'jobs'
      })),
      ...amcContracts
        .filter((c) => c.status === 'Breakdown Call' || c.status === 'PM Due')
        .map((c) => ({
          id: `n-amc-${c.id}`,
          severity: c.status === 'Breakdown Call' ? 'danger' : 'warning',
          title: `AMC ${c.status}: ${c.contractNumber}`,
          subtitle: `${c.siteName}`,
          targetPage: 'machines'
        })),
      ...lowStockMaterials.map((m) => ({
        id: `n-mat-${m.id}`,
        severity: 'warning',
        title: `Low HVAC Stock: ${m.name}`,
        subtitle: `${m.stockQty} ${m.uom} left (Min ${m.minStockLevel})`,
        targetPage: 'materials'
      })),
      ...lowStockTooling.map((t) => ({
        id: `n-tol-${t.id}`,
        severity: 'warning',
        title: `Low Refrigerant/Tool: ${t.name}`,
        subtitle: `${t.stockQty} ${t.uom} left (Min ${t.minStock})`,
        targetPage: 'tooling'
      })),
      ...invoiceDetails
        .filter((i) => i.status === 'Overdue')
        .map((i) => ({
          id: `n-inv-${i.id}`,
          severity: 'danger',
          title: `Overdue Invoice: ${i.invoiceNumber}`,
          subtitle: `${i.customer?.companyName || ''} — Balance ₹${i.balance.toLocaleString('en-IN')}`,
          targetPage: 'billing'
        }))
    ];

    return {
      invoiceDetails,
      totalSales,
      totalSalesWithGst,
      totalExpenses,
      grossProfit,
      netProfit,
      outstandingPayments,
      supplierPayables,
      suppliersWithPayable,
      pendingJobs,
      runningJobs,
      completedJobs,
      delayedJobs,
      delayedJobsList,
      materialStockValue,
      lowStockMaterials,
      lowStockTooling,
      activeAmcCount,
      amcTotalValue,
      amcHealthPct,
      monthlySeries,
      jobCostMap,
      notifications
    };
  }, [invoices, customers, suppliers, expenses, jobs, stockTransactions, toolingLogs, materials, tooling, amcContracts, procurementNotifications]);

  return (
    <ErpContext.Provider
      value={{
        activePage,
        setActivePage,
        selectedGlobalEntity,
        setSelectedGlobalEntity,
        backendConnected,
        backendChecking,
        backendError,
        refreshFromBackend,
        roles,
        users,
        currentUser,
        currentRole,
        isAuthenticated,
        loginWithCredentials,
        logout,
        canAccess,
        toggleRolePermission,
        addUser,
        updateUser,
        deleteUser,
        updateUserPassword,
        toggleUserStatus,
        customers,
        addCustomer,
        updateCustomer,
        toggleCustomerStatus,
        suppliers,
        addSupplier,
        updateSupplier,
        verifyGstin,
        purchaseOrders,
        addPurchaseOrder,
        updatePurchaseOrder,
        receivePurchaseOrder,
        paySupplier,
        supplierInvoices,
        addSupplierInvoice,
        updateSupplierInvoice,
        updateSupplierInvoiceStatus,
        deleteSupplierInvoice,
        amcContracts,
        addAmcContract,
        updateAmcStatus,
        serviceLogs,
        addServiceLog,
        completeServiceLog,
        serviceInvoices,
        addServiceInvoice,
        updateServiceInvoice,
        updateServiceInvoiceStatus,
        deleteServiceInvoice,
        materials,
        addMaterial,
        stockTransactions,
        recordStockTransaction,
        tooling,
        toolingLogs,
        addToolingItem,
        recordToolingTransaction,
        jobs,
        addJob,
        updateJob,
        deleteJob,
        productionEntries,
        addProductionEntry,
        updateProductionEntry,
        quotations,
        addQuotation,
        updateQuotation,
        updateQuotationStatus,
        convertQuotationToJob,
        invoices,
        addInvoice,
        updateInvoice,
        payments,
        recordPayment,
        expenses,
        addExpense,
        updateExpense,
        deleteExpense,
        cashExpenses,
        addCashExpense,
        updateCashExpense,
        deleteCashExpense,
        dispatches,
        addDispatch,
        updateDispatch,
        deleteDispatch,
        ewayBills,
        addEwayBill,
        updateEwayBill,
        updateEwayBillStatus,
        deleteEwayBill,
        materialRequests,
        vendors,
        procurementOrders,
        materialReceipts,
        procurementNotifications,
        fetchAssignedProjectsForMr,
        submitMaterialRequest,
        updateMaterialRequestStatus,
        reviewMaterialRequest,
        addVendor,
        updateVendor,
        toggleVendorStatus,
        createProcurementPo,
        updateProcurementPo,
        sendProcurementPo,
        updateProcurementPoStatus,
        recordProcurementReceipt,
        markProcurementNotificationRead,
        markAllProcurementNotificationsRead,
        whatsappConfig,
        whatsappMessages,
        fetchPoWhatsappHistory,
        refreshWhatsappMessageStatus,
        sendPoViaWhatsapp,
        sendDocumentViaWhatsapp,
        downloadBackendPoPdf,
        auditLogs,
        toasts,
        addToast,
        dismissToast,
        computed
      }}
    >
      {children}
    </ErpContext.Provider>
  );
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
