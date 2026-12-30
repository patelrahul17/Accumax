import { Link } from "react-router-dom";
import {
  ArrowRight, ArrowUpRight, BadgeDollarSign, Boxes,
  BriefcaseBusiness, Building2, CalendarDays, Check, Clock3, Package,
  Sparkles, Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card, PageHeading, StatusBadge } from "../components/Shared";
import { initialActivities } from "../mockData";
import { useSuperAdmin } from "../useSuperAdmin";

const moduleIcons: Record<string, LucideIcon> = {
  Users,
  BriefcaseBusiness,
  Boxes,
  Building2,
};

function MetricCard({
  title,
  value,
  change,
  icon: Icon,
  tone,
}: {
  title: string;
  value: number;
  change: string;
  icon: LucideIcon;
  tone: string;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value.toLocaleString()}</p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon size={19} /></span>
      </div>
      <div className="mt-4 flex items-center gap-1.5 text-[10px]">
        <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600"><ArrowUpRight size={13} />{change}</span>
        <span className="text-slate-400">from last month</span>
      </div>
    </Card>
  );
}

export default function SuperAdminDashboard() {
  const { modules, submodules, features, customers, subscriptions } = useSuperAdmin();
  const activeCustomers = customers.filter((customer) => customer.status === "Active").length;
  const activeSubscriptions = subscriptions.filter((subscription) => subscription.status === "Active").length;

  return (
    <div className="space-y-7">
      <PageHeading
        eyebrow="Platform overview"
        title="Good morning, Admin"
        description="Here’s what’s happening across your Kanakku platform."
        action={
          <Link to="/super-admin/customers/add" className="inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700">
            <Users size={15} /> Add customer
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <MetricCard title="Total customers" value={customers.length} change="12.8%" icon={Users} tone="bg-blue-50 text-blue-600" />
        <MetricCard title="Active customers" value={activeCustomers} change="8.2%" icon={Check} tone="bg-emerald-50 text-emerald-600" />
        <MetricCard title="Total modules" value={modules.length} change="2 new" icon={Boxes} tone="bg-violet-50 text-violet-600" />
        <MetricCard title="Total submodules" value={submodules.length} change="6.4%" icon={Package} tone="bg-amber-50 text-amber-600" />
        <MetricCard title="Total features" value={features.length} change="4 new" icon={Sparkles} tone="bg-pink-50 text-pink-600" />
        <MetricCard title="Active subscriptions" value={activeSubscriptions} change="10.1%" icon={BadgeDollarSign} tone="bg-cyan-50 text-cyan-700" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Module overview</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Your platform product catalogue</p>
            </div>
            <Link to="/super-admin/modules" className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700">Manage modules <ArrowRight size={13} /></Link>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            {modules.map((module) => {
              const Icon = moduleIcons[module.icon] ?? Boxes;
              const childModules = submodules.filter((submodule) => submodule.parentModuleId === module.id);
              const childFeatures = features.filter((feature) => feature.parentModuleId === module.id && feature.status === "Active");
              return (
                <div key={module.id} className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-200 hover:shadow-sm">
                  <div className="flex items-start justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Icon size={19} /></span>
                    <StatusBadge status={module.status} />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900">{module.name}</h3>
                  <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{module.description}</p>
                  <div className="mt-4 flex items-center gap-4 text-[10px] text-slate-500">
                    <span><strong className="text-slate-800">{childModules.length}</strong> submodules</span>
                    <span><strong className="text-slate-800">{childFeatures.length}</strong> features</span>
                    <Link to="/super-admin/modules" className="ml-auto font-semibold text-blue-600 hover:underline">View details</Link>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent customers</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Latest accounts on the platform</p>
            </div>
            <Link to="/super-admin/customers" className="text-[11px] font-semibold text-blue-600 hover:text-blue-700">View all</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {customers.slice(0, 4).map((customer, index) => (
              <div key={customer.id} className="flex items-center gap-3 px-5 py-3.5">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${["bg-blue-100 text-blue-700", "bg-violet-100 text-violet-700", "bg-amber-100 text-amber-700", "bg-emerald-100 text-emerald-700"][index % 4]}`}>
                  {customer.companyName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">{customer.companyName}</p>
                  <p className="truncate text-[10px] text-slate-500">{customer.contactName} · {customer.plan}</p>
                </div>
                <StatusBadge status={customer.status} />
              </div>
            ))}
          </div>
          <Link to="/super-admin/customers" className="flex items-center justify-center gap-1 border-t border-slate-100 py-3 text-[11px] font-semibold text-blue-600 hover:bg-slate-50">Browse customers <ArrowRight size={13} /></Link>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent subscriptions</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Latest plan activity</p>
            </div>
            <Link to="/super-admin/subscriptions" className="text-[11px] font-semibold text-blue-600 hover:text-blue-700">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[510px] text-left">
              <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Customer</th><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Renewal</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptions.slice(0, 4).map((subscription) => (
                  <tr key={subscription.id}>
                    <td className="px-5 py-3 text-xs font-medium text-slate-800">{subscription.customerName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{subscription.plan}</td>
                    <td className="px-4 py-3 text-[10px] text-slate-500">{subscription.expiryDate}</td>
                    <td className="px-5 py-3"><StatusBadge status={subscription.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent activities</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">A live view of platform events</p>
            </div>
            <Link to="/super-admin/activity-logs" className="text-[11px] font-semibold text-blue-600 hover:text-blue-700">Activity log</Link>
          </div>
          <div className="divide-y divide-slate-100">
            {initialActivities.slice(0, 4).map((activity, index) => (
              <div key={activity.id} className="flex items-start gap-3 px-5 py-3.5">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${index === 0 ? "bg-blue-50 text-blue-600" : index === 1 ? "bg-emerald-50 text-emerald-600" : index === 2 ? "bg-violet-50 text-violet-600" : "bg-amber-50 text-amber-600"}`}>
                  {activity.type === "Customer" ? <Users size={15} /> : activity.type === "Subscription" ? <CalendarDays size={15} /> : activity.type === "Module" ? <Boxes size={15} /> : <Clock3 size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-800">{activity.action}</p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-500">{activity.target} · {activity.actor}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400">{activity.date}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
