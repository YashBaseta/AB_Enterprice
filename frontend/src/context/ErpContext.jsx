import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_AMC_CONTRACTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CUSTOMERS,
  INITIAL_DISPATCHES,
  INITIAL_EXPENSES,
  INITIAL_INSPECTIONS,
  INITIAL_INVOICES,
  INITIAL_JOBS,
  INITIAL_MATERIALS,
  INITIAL_MONTHLY_HISTORY,
  INITIAL_PAYMENTS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_QUOTATIONS,
  INITIAL_ROLES,
  INITIAL_SERVICE_LOGS,
  INITIAL_SITE_LOGS,
  INITIAL_STOCK_TRANSACTIONS,
  INITIAL_SUPPLIERS,
  INITIAL_TOOLING,
  INITIAL_TOOLING_LOGS,
  INITIAL_USERS
} from '../data/seedData';
import { COMPANY_INFO, computeGstSplit, isJobDelayed, nextCode, todayISO } from '../utils/formatters';
import { api } from '../utils/api';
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

  const [theme, setTheme] = useState('dark');
  const [activePage, setActivePage] = useState('dashboard');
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
  const [purchaseOrders, setPurchaseOrders] = useState(savedLocal?.purchaseOrders || INITIAL_PURCHASE_ORDERS);
  const [inspections, setInspections] = useState(savedLocal?.inspections || INITIAL_INSPECTIONS);
  const [dispatches, setDispatches] = useState(savedLocal?.dispatches || INITIAL_DISPATCHES);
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
    setPurchaseOrders(data.purchaseOrders || []);
    setInspections(data.inspections || []);
    setDispatches(data.dispatches || []);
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
    if (restoredUser) {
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
          purchaseOrders,
          inspections,
          dispatches,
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
    purchaseOrders,
    inspections,
    dispatches,
    auditLogs
  ]);

  const currentRole = useMemo(
    () => (currentUser ? roles.find((r) => r.id === currentUser.roleId) || roles[0] : null),
    [roles, currentUser]
  );

  const actorPayload = useMemo(
    () => ({ user: currentUser?.name || 'Admin', role: currentRole?.name || 'Owner / Admin' }),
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

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      return next;
    });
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
    saveAuthSession(null);
    setCurrentUser(null);
    setIsAuthenticated(false);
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
    if (cleanPassword.length < 6) {
      addToast('Password must be at least 6 characters.', 'error');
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
    const entry = { id, date: todayISO(), ...payload };
    setProductionEntries((prev) => [entry, ...prev]);
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== payload.jobId) return j;
        const newCompleted = Math.min(j.quantity, (j.completedQty || 0) + Number(payload.completedQty || 0));
        const newRejected = (j.rejectedQty || 0) + Number(payload.rejectedQty || 0);
        let nextStatus = j.status;
        if (['PO Received', 'Material Pending', 'Site Survey'].includes(j.status)) {
          nextStatus = 'Work in Progress';
        }
        if (newCompleted >= j.quantity && j.status === 'Work in Progress') {
          nextStatus = 'Testing & Commissioning';
        }
        return {
          ...j,
          completedQty: newCompleted,
          rejectedQty: newRejected,
          status: nextStatus
        };
      })
    );
    logAudit(
      'Site Work',
      'Site Log Saved',
      `${payload.jobId}: +${payload.completedQty} completed, ${payload.rejectedQty} rework (${payload.operatorName})`
    );
    addToast(`Site progress logged for ${payload.jobId}`, 'success');
    return entry;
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
    const exp = { id, date: todayISO(), ...payload, amount: Number(payload.amount || 0) };
    setExpenses((prev) => [exp, ...prev]);
    logAudit('Expenses', 'Expense Recorded', `${exp.category}: ₹${exp.amount.toLocaleString('en-IN')} (${exp.description})`);
    addToast(`Expense recorded: ${exp.category}`, 'success');
    return exp;
  };

  // Suppliers & Purchase Orders
  const addSupplier = async (payload) => {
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

  const addPurchaseOrder = async (payload) => {
    if (backendConnected) {
      try {
        const { item } = await api.post('/purchase-orders', { ...payload, actor: actorPayload });
        if (!item) return null;
        setPurchaseOrders((prev) => upsertById(prev, item, true));
        logAudit('Suppliers', 'PO Issued', `Issued ${item.poNumber} for ${item.itemName}`);
        addToast(`Purchase Order ${item.poNumber} created`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to create purchase order');
        return null;
      }
    }

    const poNumber = nextCode('PO-2026-', purchaseOrders, 'poNumber');
    const po = { id: poNumber, poNumber, date: todayISO(), status: 'Ordered', ...payload };
    setPurchaseOrders((prev) => [po, ...prev]);
    logAudit('Suppliers', 'PO Issued', `Issued ${poNumber} for ${po.itemName}`);
    addToast(`Purchase Order ${poNumber} created`, 'success');
    return po;
  };

  const receivePurchaseOrder = async (poId) => {
    const po = purchaseOrders.find((p) => p.id === poId);
    if (!po || po.status === 'Received') return null;

    if (backendConnected) {
      try {
        const { po: updatedPo, supplier, stockTx, updatedMaterial } = await api.post(
          `/purchase-orders/${poId}/receive`,
          { actor: actorPayload }
        );
        if (updatedPo) {
          setPurchaseOrders((prev) => prev.map((p) => (p.id === poId ? updatedPo : p)));
        }
        if (supplier) {
          setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? supplier : s)));
        }
        if (stockTx) {
          setStockTransactions((prev) => upsertById(prev, stockTx, true));
        }
        if (updatedMaterial) {
          setMaterials((prev) => prev.map((m) => (m.id === updatedMaterial.id ? updatedMaterial : m)));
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
    const poTotal = Number(po.quantity) * Number(po.unitPrice);
    setSuppliers((prev) =>
      prev.map((s) => (s.id === po.supplierId ? { ...s, outstandingBalance: s.outstandingBalance + poTotal } : s))
    );
    if (po.materialId) {
      const mat = materials.find((m) => m.id === po.materialId);
      if (mat) {
        const txId = nextCode('STK-', stockTransactions, 'id');
        setStockTransactions((prev) => [
          {
            id: txId,
            date: todayISO(),
            type: 'Inward',
            materialId: po.materialId,
            jobId: '',
            quantity: Number(po.quantity),
            scrapQty: 0,
            unitCost: mat.purchasePrice,
            reference: po.poNumber,
            notes: `Received against ${po.poNumber}`
          },
          ...prev
        ]);
        setMaterials((prev) =>
          prev.map((m) => (m.id === po.materialId ? { ...m, stockQty: m.stockQty + Number(po.quantity) } : m))
        );
      }
    }
    logAudit('Suppliers', 'PO Received', `Received ${po.poNumber}; updated supplier balance`);
    addToast(`${po.poNumber} marked Received`, 'success');
    return true;
  };

  const paySupplier = async (supplierId, amount) => {
    const amt = Number(amount || 0);
    const sup = suppliers.find((s) => s.id === supplierId);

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

  // Testing & Commissioning
  const addInspection = async (payload) => {
    if (backendConnected) {
      try {
        const { item, updatedJob } = await api.post('/inspections', {
          inspector: currentUser?.name || 'Engineer',
          ...payload,
          actor: actorPayload
        });
        if (!item) return null;
        setInspections((prev) => upsertById(prev, item, true));
        if (updatedJob) {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }
        logAudit('Testing & Commissioning', 'Report Logged', `${item.id} for ${payload.jobId}: ${payload.status}`);
        addToast(`Commissioning Report ${item.id} saved`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to save commissioning report');
        return null;
      }
    }

    const id = nextCode('TC-2026-', inspections, 'id');
    const qc = { id, date: todayISO(), inspector: currentUser?.name || 'Engineer', ...payload };
    setInspections((prev) => [qc, ...prev]);
    if (payload.status === 'Passed') {
      setJobs((prev) =>
        prev.map((j) =>
          j.id === payload.jobId
            ? { ...j, status: 'Completed', actualCompletionDate: j.actualCompletionDate || todayISO() }
            : j
        )
      );
    }
    logAudit('Testing & Commissioning', 'Report Logged', `${id} for ${payload.jobId}: ${payload.status}`);
    addToast(`Commissioning Report ${id} saved`, 'success');
    return qc;
  };

  // Dispatch
  const addDispatch = async (payload) => {
    if (backendConnected) {
      try {
        const { item, updatedJob } = await api.post('/dispatches', { ...payload, actor: actorPayload });
        if (!item) return null;
        setDispatches((prev) => upsertById(prev, item, true));
        if (updatedJob) {
          setJobs((prev) => prev.map((j) => (j.id === updatedJob.id ? updatedJob : j)));
        }
        logAudit('Dispatch', 'Dispatched', `${item.dispatchNumber} for ${payload.jobId} (${payload.dispatchQty} Units)`);
        addToast(`Site Dispatch ${item.dispatchNumber} recorded`, 'success');
        return item;
      } catch (e) {
        syncError(e, 'Failed to record site dispatch');
        return null;
      }
    }

    const dispatchNumber = nextCode('DC-2026-', dispatches, 'dispatchNumber');
    const challanNumber = nextCode('CHLN-2026-', dispatches, 'challanNumber');
    const rec = { id: dispatchNumber, dispatchNumber, challanNumber, date: todayISO(), ...payload };
    setDispatches((prev) => [rec, ...prev]);
    setJobs((prev) => prev.map((j) => (j.id === payload.jobId ? { ...j, status: 'Dispatched' } : j)));
    logAudit('Dispatch', 'Dispatched', `${dispatchNumber} for ${payload.jobId} (${payload.dispatchQty} Units)`);
    addToast(`Site Dispatch ${dispatchNumber} recorded`, 'success');
    return rec;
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
  }, [invoices, customers, suppliers, expenses, jobs, stockTransactions, toolingLogs, materials, tooling, amcContracts]);

  return (
    <ErpContext.Provider
      value={{
        theme,
        toggleTheme,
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
        updateUserPassword,
        toggleUserStatus,
        customers,
        addCustomer,
        updateCustomer,
        toggleCustomerStatus,
        suppliers,
        addSupplier,
        purchaseOrders,
        addPurchaseOrder,
        receivePurchaseOrder,
        paySupplier,
        amcContracts,
        addAmcContract,
        updateAmcStatus,
        serviceLogs,
        addServiceLog,
        completeServiceLog,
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
        productionEntries,
        addProductionEntry,
        quotations,
        addQuotation,
        updateQuotation,
        updateQuotationStatus,
        convertQuotationToJob,
        invoices,
        addInvoice,
        payments,
        recordPayment,
        expenses,
        addExpense,
        inspections,
        addInspection,
        dispatches,
        addDispatch,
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
