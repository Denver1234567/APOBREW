export const VARIETIES = ['Arabica', 'Robusta', 'Liberica', 'Excelsa']
export const PROCESSES = ['Washed', 'Natural', 'Honey', 'Wet-hulled', 'Anaerobic']
export const MUNICIPALITIES = ['Santa Cruz', 'Bansalan', 'Digos City', 'Matanao', 'Kiblawan', 'Magsaysay', 'Other']
export const STAGES = ['harvest', 'processing', 'drying', 'hulling', 'storage', 'grading', 'transport', 'sale']

export const ROLE_LABEL = {
  farmer: 'Farmer',
  buyer: 'Buyer',
  coop_admin: 'Cooperative Admin',
  admin: 'System Admin',
}

// Commercial tiers by defect percentage (project document: Grades 1-4 for 10%-40% defects)
export const GRADES = {
  1: { label: 'Grade 1', range: 'up to 10% defects', color: 'bg-ok-bg text-ok-fg' },
  2: { label: 'Grade 2', range: '10-20% defects', color: 'bg-lime-bg text-lime-fg' },
  3: { label: 'Grade 3', range: '20-30% defects', color: 'bg-warn-bg text-warn-fg' },
  4: { label: 'Grade 4', range: '30-40% defects', color: 'bg-orange-bg text-orange-fg' },
}

export function gradeFromDefects(pct) {
  if (pct <= 10) return 1
  if (pct <= 20) return 2
  if (pct <= 30) return 3
  return 4
}

// ISO/IEC 25010 characteristics for the evaluation questionnaire
export const ISO_25010 = [
  { key: 'functional_suitability', title: 'Functional Suitability', items: [
    'The system provides all the functions I need (traceability, grading, auction).',
    'The functions of the system work correctly and give accurate results.',
  ]},
  { key: 'performance_efficiency', title: 'Performance Efficiency', items: [
    'The system responds quickly to my actions.',
    'The AI quality assessment returns results in an acceptable time.',
  ]},
  { key: 'usability', title: 'Usability', items: [
    'The system is easy to learn and use.',
    'The interface is clear and works well on my device.',
  ]},
  { key: 'reliability', title: 'Reliability', items: [
    'The system works without errors or unexpected failures.',
    'The system keeps my data intact and available when I need it.',
  ]},
  { key: 'security', title: 'Security', items: [
    'My personal and farm data are protected from unauthorized access.',
    'Only authorized users can perform restricted actions.',
  ]},
  { key: 'compatibility', title: 'Compatibility', items: [
    'The system works well with the browsers and devices I use.',
  ]},
  { key: 'maintainability', title: 'Maintainability', items: [
    'The system appears easy to update and improve.',
  ]},
  { key: 'portability', title: 'Portability', items: [
    'I can use the system from different devices and locations.',
  ]},
]

export const LIKERT = [
  [5, 'Strongly Agree'], [4, 'Agree'], [3, 'Neutral'], [2, 'Disagree'], [1, 'Strongly Disagree'],
]
