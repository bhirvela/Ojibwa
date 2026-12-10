// Public connection settings. Both values are designed to be public: the
// database's Row Level Security rules decide what each person may see or do.
// Never put the secret/service_role key or the database password here.
export const SUPABASE_URL = 'https://vhcwzjsxhbqkwqwntyip.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_aw0shhRFIulBxeSC9ewJsg_h3mkQG07';

export const LEVELS = ['SV', 'JV', 'Prep', 'Team', 'Special'];
export const TIME_ZONES = [
  ['America/Chicago', 'Central'],
  ['America/New_York', 'Eastern'],
  ['America/Denver', 'Mountain'],
  ['America/Los_Angeles', 'Pacific'],
];

// "The Week 2026" setup, offered when creating a new session.
export const DEFAULTS_2026 = {
  levelPoints: { SV: 15, JV: 10, Prep: 5, Team: 15 },
  regular: ['Basketball', 'Box Hockey', 'Cornhole', 'Field Hockey', 'Floor Hockey', 'Football', "FT/3's",
            'Horseshoes/Ping Pong', 'Newcombe', 'Shuffleboard', 'Soccer', 'Softball', 'Tennis', 'Tug of War',
            'Volleyball'],
  special: ['Song', 'Talent', 'Swimming', 'Track', 'Obstacle'],
  teamOverrides: { 'Tug of War': 20, 'Field Hockey': 20 },
  teams: [
    ['Notre Dame', 'ND', '#0C2340', '#C99700'], ['Clemson', 'CU', '#F56600', '#522D80'],
    ['Alabama', 'BAMA', '#9E1B32', '#828A8F'], ['Indiana', 'IU', '#990000', '#EEEDEB'],
    ['Kansas', 'KU', '#0051BA', '#E8000D'], ['Illinois', 'ILL', '#E84A27', '#13294B'],
    ['Ole Miss', 'OM', '#CE1126', '#14213D'], ['USC', 'USC', '#990000', '#FFC72C'],
    ['Army', 'ARMY', '#000000', '#D4BF91'], ['Iowa', 'IOWA', '#000000', '#FFCD00'],
  ],
};
