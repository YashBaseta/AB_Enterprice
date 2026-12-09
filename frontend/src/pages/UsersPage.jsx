import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { MODULE_DEFINITIONS } from '../data/seedData';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { getStatusBadgeClass } from '../utils/formatters';

export function UsersPage() {
  const {
    users,
    roles,
    currentRole,
    addUser,
    toggleUserStatus,
    toggleRolePermission,
    auditLogs
  } = useErp();

  const [tab, setTab] = useState('users');
  const [showUserModal, setShowUserModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    roleId: roles[4]?.id || 'role-operator',
    phone: '',
    shift: 'Day Shift'
  });

  const isOwner = currentRole?.id === 'role-owner';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Users, Role Permissions &amp; Audit Logs</h1>
          <p className="page-subtitle">
            Role-based module access control for Owner, Project &amp; Site Engineer, Store Manager, Accounts &amp; HVAC Technicians
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => setShowUserModal(true)}>
            <Icon name="plus" size={16} /> Add Staff User
          </button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>
          Staff Users ({users.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'rbac' ? 'active' : ''}`} onClick={() => setTab('rbac')}>
          Module Access Control Matrix
        </button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>
          System Audit Logs ({auditLogs.length})
        </button>
      </div>

      {tab === 'users' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Employee Name</th>
                <th>Email & Phone</th>
                <th>Assigned Role</th>
                <th>Shift</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const role = roles.find((r) => r.id === u.roleId);
                return (
                  <tr key={u.id}>
                    <td className="mono">{u.id}</td>
                    <td style={{ fontWeight: 600 }}>{u.name}</td>
                    <td>
                      <div>{u.email}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{u.phone}</div>
                    </td>
                    <td><span className="badge badge-cyan">{role?.name}</span></td>
                    <td>{u.shift}</td>
                    <td><span className={`badge ${getStatusBadgeClass(u.status)}`}>{u.status}</span></td>
                    <td className="text-right">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleUserStatus(u.id)}>
                        {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Module Access Matrix</h3>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {isOwner ? 'Click any checkbox to toggle live module access per role' : 'Read-only (Switch to Owner / Admin to edit)'}
            </span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ERP Module</th>
                  {roles.map((r) => (
                    <th key={r.id} style={{ textAlign: 'center' }}>{r.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODULE_DEFINITIONS.map((mod) => (
                  <tr key={mod.id}>
                    <td>
                      <strong>{mod.label}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{mod.section}</div>
                    </td>
                    {roles.map((r) => {
                      const checked = r.permissions.includes(mod.id);
                      const locked = r.id === 'role-owner' && mod.id === 'users';
                      return (
                        <td key={r.id} style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!isOwner || locked}
                            onChange={() => toggleRolePermission(r.id, mod.id)}
                            style={{ width: 16, height: 16, cursor: isOwner && !locked ? 'pointer' : 'not-allowed' }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>User & Role</th>
                <th>Module</th>
                <th>Action</th>
                <th>Traceable Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((a) => (
                <tr key={a.id}>
                  <td className="mono" style={{ fontSize: 12 }}>{a.timestamp}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{a.user}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.role}</div>
                  </td>
                  <td><span className="badge badge-neutral">{a.module}</span></td>
                  <td><span className="badge badge-cyan">{a.action}</span></td>
                  <td>{a.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showUserModal && (
        <Modal
          title="Add AB ENTERPRISE Staff User"
          onClose={() => setShowUserModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowUserModal(false)}>Cancel</button>
              <button type="submit" form="user-form" className="btn btn-primary">Create User</button>
            </>
          }
        >
          <form
            id="user-form"
            onSubmit={(e) => {
              e.preventDefault();
              addUser(form);
              setShowUserModal(false);
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Email *</label>
              <input type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Role *</label>
              <select className="select" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Shift</label>
              <select className="select" value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })}>
                <option value="General">General</option>
                <option value="Day Shift">Day Shift</option>
                <option value="Night Shift">Night Shift</option>
              </select>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
