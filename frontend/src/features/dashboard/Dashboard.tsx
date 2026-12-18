import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { AppShell } from '../../components/AppShell';
import { RiskOverviewResponse } from '../../lib/types';

interface Summary {
  role: string;
  stats: {
    availableLots?: number;
    openRequests?: number;
    activeDeliveries?: number;
  };
}

export default function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [risk, setRisk] = useState<RiskOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSummary();
  }, []);

  async function loadSummary() {
    try {
      const [summaryData, riskData] = await Promise.all([
        api<Summary>('/dashboard/summary'),
        api<RiskOverviewResponse>('/risk/overview?cachedOnly=true').catch(() => null),
      ]);
      setSummary(summaryData);
      setRisk(riskData);
    } catch (error) {
      console.error('Failed to load summary:', error);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-xl text-slate-600">Loading dashboard...</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Relief Operations Dashboard</h2>
              <p className="text-sm text-gray-600">
                Real-time inventory, shelter demand, deliveries, and ColdWave exposure intelligence.
              </p>
            </div>
            <Link
              to="/coldwave"
              className="inline-flex items-center px-4 py-2 rounded-md text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700"
            >
              Open ColdWave Radar →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-white overflow-hidden shadow-sm border border-slate-200 rounded-lg">
              <div className="p-5">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="text-3xl">📦</div>
                  </div>
                  <div className="ml-5 w-0 flex-1">
                    <dl>
                      <dt className="text-sm font-medium text-gray-500 truncate">
                        Available Inventory
                      </dt>
                      <dd className="text-lg font-medium text-gray-900">
                        {summary?.stats.availableLots || 0}
                      </dd>
                    </dl>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white overflow-hidden shadow-sm border border-slate-200 rounded-lg">
              <div className="p-5">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="text-3xl">📋</div>
                  </div>
                  <div className="ml-5 w-0 flex-1">
                    <dl>
                      <dt className="text-sm font-medium text-gray-500 truncate">
                        Open Requests
                      </dt>
                      <dd className="text-lg font-medium text-gray-900">
                        {summary?.stats.openRequests || 0}
                      </dd>
                    </dl>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white overflow-hidden shadow-sm border border-slate-200 rounded-lg">
              <div className="p-5">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="text-3xl">🚚</div>
                  </div>
                  <div className="ml-5 w-0 flex-1">
                    <dl>
                      <dt className="text-sm font-medium text-gray-500 truncate">
                        Active Deliveries
                      </dt>
                      <dd className="text-lg font-medium text-gray-900">
                        {summary?.stats.activeDeliveries || 0}
                      </dd>
                    </dl>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white overflow-hidden shadow-sm border border-sky-200 rounded-lg">
              <div className="p-5">
                <div className="flex items-center">
                  <div className="flex-shrink-0">
                    <div className="text-3xl">❄️</div>
                  </div>
                  <div className="ml-5 w-0 flex-1">
                    <dl>
                      <dt className="text-sm font-medium text-gray-500 truncate">
                        High-Risk Shelters
                      </dt>
                      <dd className="text-lg font-semibold text-red-600">
                        {risk ? risk.summary.highRiskShelters : '—'}
                      </dd>
                    </dl>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white shadow-sm border border-slate-200 overflow-hidden sm:rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Quick Actions</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <Link
                to="/coldwave"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-sky-600 hover:bg-sky-700"
              >
                ColdWave Radar
              </Link>
              <Link
                to="/dispatch"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700"
              >
                Live Map &amp; Dispatch
              </Link>
              <Link
                to="/simulator"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-amber-600 hover:bg-amber-700"
              >
                What-If Simulator
              </Link>
              <Link
                to="/inventory"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700"
              >
                View Inventory
              </Link>
              <Link
                to="/requests"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-green-600 hover:bg-green-700"
              >
                View Requests
              </Link>
              <Link
                to="/deliveries"
                className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-purple-600 hover:bg-purple-700"
              >
                My Deliveries
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
