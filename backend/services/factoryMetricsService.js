// Validation funnel numbers per project. Internal traffic (founder, friends) is always excluded.
import mongoose from 'mongoose';
import { Event } from '../models/Event.js';
import { Lead } from '../models/Lead.js';

/** Pure: funnel rates from raw counts. Rates are null when the denominator is zero. */
export function computeFunnel({ pageviews = 0, uniqueVisitors = 0, signups = 0, confirmed = 0 }) {
  const rate = (num, den) => (den > 0 ? num / den : null);
  return {
    pageviews,
    uniqueVisitors,
    signups,
    confirmed,
    signupRate: rate(signups, uniqueVisitors),
    confirmRate: rate(confirmed, signups),
  };
}

/** Funnel counts for many projects at once: { [projectId]: funnel }. */
export async function getProjectFunnels(projectIds) {
  const ids = projectIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  if (!ids.length) return {};
  const [events, leads] = await Promise.all([
    Event.aggregate([
      { $match: { projectId: { $in: ids }, type: 'pageview', isInternal: false } },
      {
        $group: {
          _id: '$projectId',
          pageviews: { $sum: 1 },
          // Unique visitors = distinct daily IP hashes (the hash rotates daily).
          visitors: { $addToSet: '$ipHash' },
        },
      },
      { $project: { pageviews: 1, uniqueVisitors: { $size: '$visitors' } } },
    ]),
    Lead.aggregate([
      { $match: { projectId: { $in: ids }, isInternal: false } },
      {
        $group: {
          _id: '$projectId',
          signups: { $sum: 1 },
          confirmed: { $sum: { $cond: [{ $ne: ['$doubleOptInAt', null] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const out = {};
  for (const id of ids) out[String(id)] = { pageviews: 0, uniqueVisitors: 0, signups: 0, confirmed: 0 };
  for (const e of events)
    Object.assign(out[String(e._id)], { pageviews: e.pageviews, uniqueVisitors: e.uniqueVisitors });
  for (const l of leads) Object.assign(out[String(l._id)], { signups: l.signups, confirmed: l.confirmed });
  for (const key of Object.keys(out)) out[key] = computeFunnel(out[key]);
  return out;
}
