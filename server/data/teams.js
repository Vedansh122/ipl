export const IPL_TEAMS = [
  { id: 'MI', name: 'Mumbai Indians', color: '#004BA0' },
  { id: 'CSK', name: 'Chennai Super Kings', color: '#F9CD05' },
  { id: 'RCB', name: 'Royal Challengers', color: '#EC1C24' },
  { id: 'KKR', name: 'Kolkata Knight Riders', color: '#3A225D' },
  { id: 'DC', name: 'Delhi Capitals', color: '#0078BC' },
  { id: 'SRH', name: 'Sunrisers Hyderabad', color: '#F7A721' },
  { id: 'RR', name: 'Rajasthan Royals', color: '#EA1A85' },
  { id: 'GT', name: 'Gujarat Titans', color: '#1C4B9C' },
  { id: 'LSG', name: 'Lucknow Super Giants', color: '#A72056' },
  { id: 'PBKS', name: 'Punjab Kings', color: '#ED1B24' },
]

export const teamById = new Map(IPL_TEAMS.map((team) => [team.id, team]))
