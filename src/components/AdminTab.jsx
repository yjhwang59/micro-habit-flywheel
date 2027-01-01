import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Cloud,
  Copy,
  GitBranch,
  History,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ROLE_LABELS, ROLES } from '../../shared/rbac';
import { api } from '../utils/api';

const bumpSemver = (versionStr, bumpType) => {
  const clean = (versionStr || 'v1.0.0').replace(/^v/, '');
  const parts = clean.split('.').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  if (bumpType === 'Major') {
    parts[0] += 1;
    parts[1] = 0;
    parts[2] = 0;
  } else if (bumpType === 'Minor') {
    parts[1] += 1;
    parts[2] = 0;
  } else if (bumpType === 'Patch') {
    parts[2] += 1;
  }
  return `v${parts.join('.')}`;
};

export default function AdminTab({
  currentUser,
  versions,
  latestVersion,
  currentDate,
  darkMode,
  card,
  subtleBg,
  subText,
  inputCls,
  onVersionPublished,
  onToast,
}) {
  const [subTab, setSubTab] = useState('users'); // users | invites | changelog
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // 新增邀請碼表單
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteMaxUses, setInviteMaxUses] = useState(10);
  const [inviteDays, setInviteDays] = useState(30);
  const [copiedCode, setCopiedCode] = useState('');

  // 版本發布
  const [bumpNote, setBumpNote] = useState('');

  const loadAdminData = async () => {
    setLoading(true);
    const [ovRes, usersRes, invRes, audRes] = await Promise.all([
      api.adminGetOverview(),
      api.adminGetUsers(),
      api.adminGetInvites(),
      api.adminGetAuditLogs(),
    ]);
    if (ovRes.ok) setOverview(ovRes.data);
    if (usersRes.ok) setUsers(usersRes.data.users || []);
    if (invRes.ok) setInvites(invRes.data.invites || []);
    if (audRes.ok) setAuditLogs(audRes.data.logs || []);
    setLoading(false);
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleUpdateUser = async (userId, patch) => {
    const res = await api.adminUpdateUser(userId, patch);
    if (!res.ok) {
      onToast(res.message || '更新使用者失敗');
      return;
    }
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, role: res.data.role, status: res.data.status } : u))
    );
    onToast('已更新使用者權限狀態');
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    const res = await api.adminCreateInvite({
      label: inviteLabel.trim() || '好友邀請碼',
      targetRole: ROLES.FRIEND,
      maxUses: Number(inviteMaxUses) || 10,
      expiresDays: Number(inviteDays) || 30,
    });
    if (!res.ok) {
      onToast(res.message || '建立邀請碼失敗');
      return;
    }
    setInvites((prev) => [res.data.invite, ...prev]);
    setInviteLabel('');
    onToast(`已建立好友邀請碼：${res.data.invite.code}`);
  };

  const handleRevokeInvite = async (code) => {
    const res = await api.adminRevokeInvite(code);
    if (!res.ok) {
      onToast(res.message || '撤銷失敗');
      return;
    }
    setInvites((prev) =>
      prev.map((inv) => (inv.code === code ? { ...inv, revoked_at: new Date().toISOString() } : inv))
    );
    onToast(`已撤銷邀請碼 ${code}`);
  };

  const handleCopyInviteLink = async (code) => {
    const link = `${window.location.origin}/?invite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedCode(code);
      onToast('已複製好友邀請連結');
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      onToast(link);
    }
  };

  const handlePublishVersion = async (bumpType) => {
    const nextVer = bumpSemver(latestVersion, bumpType);
    if (!nextVer) return;
    const res = await api.adminPublishVersion({
      version: nextVer,
      type: bumpType,
      note: bumpNote.trim() || `例行 ${bumpType} 版本更新`,
      date: currentDate,
    });
    if (!res.ok) {
      onToast(res.message || '版本發布失敗');
      return;
    }
    onVersionPublished(res.data.entry);
    setBumpNote('');
    onToast(`已發布 ${nextVer} 至 Cloudflare D1`);
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#6B8E7B]" />
            系統管理後台（站長專屬）
          </h2>
          <p className={`text-sm mt-1 ${subText}`}>
            管理會員與好友權限、產生好友邀請連結、發布系統版本與查閱稽核紀錄（不顯示他人私密反省內容）。
          </p>
        </div>
        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer self-start sm:self-auto ${card} hover:opacity-80`}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#6B8E7B] ${loading ? 'animate-spin' : ''}`} />
          重新整理
        </button>
      </div>

      {/* 全站匿名彙總統計卡 */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-4 rounded-2xl border ${card}`}>
            <p className={`text-xs ${subText}`}>總會員數</p>
            <p className="text-2xl font-bold mt-1 text-[#6B8E7B]">{overview.totalUsers}</p>
            <p className={`text-[11px] ${subText}`}>
              好友 {overview.friendCount} · 一般 {overview.memberCount}
            </p>
          </div>
          <div className={`p-4 rounded-2xl border ${card}`}>
            <p className={`text-xs ${subText}`}>全站啟用習慣</p>
            <p className="text-2xl font-bold mt-1">{overview.activeHabits}</p>
            <p className={`text-[11px] ${subText}`}>跨使用者統計</p>
          </div>
          <div className={`p-4 rounded-2xl border ${card}`}>
            <p className={`text-xs ${subText}`}>累計打卡天次</p>
            <p className="text-2xl font-bold mt-1 text-[#D99B66]">{overview.totalLogs}</p>
            <p className={`text-[11px] ${subText}`}>正式存檔 {overview.archivedLogs}</p>
          </div>
          <div className={`p-4 rounded-2xl border ${card}`}>
            <p className={`text-xs ${subText}`}>資料庫狀態</p>
            <p className="text-sm font-bold mt-2 text-[#6B8E7B] flex items-center gap-1">
              <Cloud className="w-4 h-4" /> Cloudflare D1
            </p>
            <p className={`text-[11px] ${subText}`}>APAC · RBAC 已啟用</p>
          </div>
        </div>
      )}

      {/* 子分頁 */}
      <div className={`inline-flex flex-wrap p-1 rounded-xl border ${card}`}>
        {[
          { id: 'users', label: '好友與權限', icon: Users },
          { id: 'invites', label: '邀請碼中心', icon: KeyRound },
          { id: 'changelog', label: '版本與稽核', icon: GitBranch },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                active ? 'bg-[#6B8E7B] text-white' : `${subText} hover:opacity-80`
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 子分頁 1：會員與權限管理 */}
      {subTab === 'users' && (
        <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
          <h3 className="font-bold text-base">會員清單與角色指派（{users.length}）</h3>
          <div className="divide-y divide-inherit">
            {users.map((u) => {
              const isSelf = u.id === currentUser?.id;
              return (
                <div
                  key={u.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold">{u.name}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                      {u.status === 'suspended' && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 font-semibold">
                          已停權
                        </span>
                      )}
                      {isSelf && <span className={`text-[11px] ${subText}`}>（目前帳號）</span>}
                    </div>
                    <p className={`text-xs mt-0.5 ${subText}`}>
                      {u.email} · {u.habitCount} 項習慣 · {u.logCount} 天打卡
                    </p>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <select
                        value={u.role}
                        onChange={(e) => handleUpdateUser(u.id, { role: e.target.value })}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs outline-none cursor-pointer ${inputCls}`}
                      >
                        <option value="member">會員 (member)</option>
                        <option value="friend">受邀好友 (friend)</option>
                        <option value="admin">站長 (admin)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateUser(u.id, {
                            status: u.status === 'suspended' ? 'active' : 'suspended',
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition ${
                          u.status === 'suspended'
                            ? 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                            : 'bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                        }`}
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {u.status === 'suspended' ? '恢復啟用' : '停權'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {users.length === 0 && (
              <p className={`py-6 text-center text-xs ${subText}`}>尚無其他會員資料。</p>
            )}
          </div>
        </section>
      )}

      {/* 子分頁 2：好友邀請碼中心 */}
      {subTab === 'invites' && (
        <div className="space-y-4">
          <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
            <div>
              <h3 className="font-bold text-base">產生好友專屬邀請連結</h3>
              <p className={`text-xs mt-0.5 ${subText}`}>
                好友點擊連結並以 Google 登入，或在登入後輸入邀請碼，即可自動升級為「受邀好友（30 項習慣額度）」。
              </p>
            </div>
            <form onSubmit={handleCreateInvite} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={inviteLabel}
                onChange={(e) => setInviteLabel(e.target.value)}
                placeholder="備註標籤（例如：單車好友團）"
                className={`sm:col-span-5 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
              />
              <label className="sm:col-span-2 flex items-center gap-1 text-xs">
                <span className={subText}>次數</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(e.target.value)}
                  className={`w-full px-2 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                />
              </label>
              <label className="sm:col-span-2 flex items-center gap-1 text-xs">
                <span className={subText}>天數</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={inviteDays}
                  onChange={(e) => setInviteDays(e.target.value)}
                  className={`w-full px-2 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                />
              </label>
              <button
                type="submit"
                className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
              >
                <Plus className="w-4 h-4" /> 建立邀請碼
              </button>
            </form>
          </section>

          <section className={`p-5 rounded-2xl border space-y-3 ${card}`}>
            <h3 className="font-bold text-sm">邀請碼清單（{invites.length}）</h3>
            <div className="divide-y divide-inherit">
              {invites.map((inv) => {
                const revoked = Boolean(inv.revoked_at);
                return (
                  <div
                    key={inv.code}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#6B8E7B]">{inv.code}</span>
                        <span className="text-xs font-medium">{inv.label}</span>
                        {revoked && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500">
                            已撤銷
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-0.5 ${subText}`}>
                        已使用 {inv.used_count} / {inv.max_uses} 次
                        {inv.expires_at ? ` · 到期 ${inv.expires_at.slice(0, 10)}` : ''}
                      </p>
                    </div>
                    {!revoked && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyInviteLink(inv.code)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subtleBg} hover:opacity-80`}
                        >
                          {copiedCode === inv.code ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#6B8E7B]" /> 已複製
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-[#6B8E7B]" /> 複製邀請連結
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.code)}
                          className="px-2.5 py-1.5 rounded-xl text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          撤銷
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {invites.length === 0 && (
                <p className={`py-4 text-center text-xs ${subText}`}>尚未建立任何好友邀請碼。</p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 子分頁 3：版本發布與稽核日誌 */}
      {subTab === 'changelog' && (
        <div className="space-y-5">
          <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="font-bold text-base flex items-center gap-2">
                版本更新發布 (Version Bump)
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B]">
                  目前 {latestVersion}
                </span>
              </h3>
              <span className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full ${subtleBg} ${subText}`}>
                <Cloud className="w-3.5 h-3.5 text-[#6B8E7B]" /> Cloudflare D1 app_versions
              </span>
            </div>

            <textarea
              rows={2}
              value={bumpNote}
              onChange={(e) => setBumpNote(e.target.value)}
              placeholder="輸入版本更新說明..."
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none resize-none ${inputCls}`}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { type: 'Major', desc: '重大架構改版', cls: 'bg-rose-600/90 hover:bg-rose-600 text-white' },
                { type: 'Minor', desc: '新增功能模組', cls: 'bg-[#6B8E7B] hover:opacity-90 text-white' },
                { type: 'Patch', desc: '修復與微調', cls: 'bg-[#D99B66] hover:opacity-90 text-white' },
              ].map((btn) => (
                <button
                  key={btn.type}
                  type="button"
                  onClick={() => handlePublishVersion(btn.type)}
                  className={`p-3 rounded-xl text-left transition cursor-pointer ${btn.cls}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{btn.type} 升版</span>
                    <span className="text-xs opacity-90 font-mono">{bumpSemver(latestVersion, btn.type)}</span>
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5">{btn.desc}</p>
                </button>
              ))}
            </div>
          </section>

          <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
            <h3 className="font-bold text-base flex items-center gap-2">
              <History className="w-4 h-4 text-[#6B8E7B]" />
              歷史版本時間軸
            </h3>
            <div className="relative pl-5 space-y-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[#6B8E7B]/25">
              {versions.map((v, idx) => (
                <div key={v.id} className="relative">
                  <span
                    className={`absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full border-2 ${
                      idx === 0
                        ? 'bg-[#6B8E7B] border-[#6B8E7B]'
                        : `${darkMode ? 'bg-[#212523]' : 'bg-white'} border-[#6B8E7B]/60`
                    }`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold font-mono text-sm">{v.version}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-[#6B8E7B]/15 text-[#6B8E7B]">
                      {v.type}
                    </span>
                    <span className={`text-xs ${subText}`}>{v.date}</span>
                  </div>
                  <p className={`text-sm mt-1 leading-relaxed ${subText}`}>{v.note}</p>
                </div>
              ))}
            </div>
          </section>

          {auditLogs.length > 0 && (
            <section className={`p-5 rounded-2xl border space-y-3 ${card}`}>
              <h3 className="font-bold text-sm">最近系統稽核紀錄</h3>
              <div className="divide-y divide-inherit text-xs">
                {auditLogs.slice(0, 15).map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                    <span>
                      <strong className="font-mono text-[#6B8E7B]">{a.action}</strong>{' '}
                      <span className={subText}>
                        ({a.target_type}:{a.target_id}) · {a.actor_email || 'system'}
                      </span>
                    </span>
                    <span className={`font-mono shrink-0 ${subText}`}>{a.created_at?.slice(0, 19).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
