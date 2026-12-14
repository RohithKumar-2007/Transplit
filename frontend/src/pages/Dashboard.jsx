import SummaryCard from '../components/SummaryCard';
import TripCard from '../components/TripCard';
import '../styles/dashboard.css';

// Static placeholder data for the initial layout preview
const SUMMARY_STATS = [
  {
    id: 'total-trips',
    label: 'Total Trips',
    value: '3',
    hint: 'Sample planned & past trips',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z" />
        <path d="M9 3v15" />
        <path d="M15 6v15" />
      </svg>
    ),
  },
  {
    id: 'total-expenses',
    label: 'Total Expenses',
    value: '₹2,480',
    hint: 'Placeholder group total',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
  },
  {
    id: 'active-trips',
    label: 'Active Trips',
    value: '2',
    hint: 'Currently in progress',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
      </svg>
    ),
  },
];

const SAMPLE_TRIPS = [
  {
    id: 'trip-1',
    title: 'Coorg Rainforest Retreat',
    destination: 'Coorg, Karnataka',
    dates: 'Oct 12 – Oct 15, 2026',
    participants: 5,
    status: 'Active',
  },
  {
    id: 'trip-2',
    title: 'Goa Coastal Roadtrip',
    destination: 'North Goa, India',
    dates: 'Nov 04 – Nov 08, 2026',
    participants: 4,
    status: 'Upcoming',
  },
  {
    id: 'trip-3',
    title: 'Munnar Tea Trail',
    destination: 'Munnar, Kerala',
    dates: 'Aug 18 – Aug 21, 2026',
    participants: 6,
    status: 'Completed',
  },
];

function Dashboard() {
  return (
    <div className="dashboard">
      <section className="summary-grid" aria-label="Dashboard overview">
        {SUMMARY_STATS.map((stat) => (
          <SummaryCard
            key={stat.id}
            label={stat.label}
            value={stat.value}
            hint={stat.hint}
            icon={stat.icon}
          />
        ))}
      </section>

      <section className="trips-section" aria-labelledby="your-trips-heading">
        <div className="section-header">
          <h2 id="your-trips-heading" className="section-title">Your Trips</h2>
          <span className="section-caption">Sample trip preview (static placeholder data)</span>
        </div>

        <div className="trips-grid">
          {SAMPLE_TRIPS.map((trip) => (
            <TripCard
              key={trip.id}
              title={trip.title}
              destination={trip.destination}
              dates={trip.dates}
              participants={trip.participants}
              status={trip.status}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
