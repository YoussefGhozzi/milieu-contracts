import { z } from 'zod';

/*
 * Finances (module ajouté après le MVP) : dépenses des salles, salaires, loyers, factures et devis, résultat mensuel.
 * Partagé par l'API et MILIEU Staff. Montants en MILLIMES entiers (1 DT = 1 000 millimes), mois au format AAAA-MM.
 *
 * Définitions (identiques partout) :
 * - une dépense compte dans le mois choisi à la saisie (par défaut le mois de la saisie), même si la facture couvre
 *   un trimestre : c'est le mois où elle est payée ;
 * - salaires et loyers sont ajoutés automatiquement chaque mois (ligne « automatique ») : salaire mensuel fixé par
 *   l'administrateur pour chaque coach et chaque accueil actif, loyer des salles dont le local est loué ;
 * - revenus = encaissements : recharges de jetons au comptoir (date du reçu) + factures payées (date du paiement, TTC) ;
 * - résultat = revenus − dépenses (positif : gain ; négatif : perte).
 */

/* ------------------------------- Mois ------------------------------- */

export const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mois au format AAAA-MM.');
export type Month = z.infer<typeof MonthSchema>;

const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTH_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Mois (AAAA-MM) d'une date AAAA-MM-JJ. */
export const monthOfDay = (day: string): Month => day.slice(0, 7);
/** Mois décalé de `n` mois (n négatif : mois précédents). */
export function shiftMonth(month: Month, n: number): Month {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}
/** Premier et dernier jour du mois (AAAA-MM-JJ). */
export function monthBounds(month: Month) {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(last).padStart(2, '0')}` };
}
/** Les 12 mois de l'année (« 2026-01 » … « 2026-12 »). */
export const monthsOfYear = (year: number): Month[] => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
/** « décembre 2026 ». */
export const monthLabel = (month: Month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** « déc. » */
export const monthShort = (month: Month) => MONTH_SHORT[Number(month.slice(5, 7)) - 1]!;

/** Montant en DT lisible : « 1 250,500 DT » (3 décimales seulement s'il y a des millimes). */
export function formatMillimes(millimes: number, opts: { sign?: boolean } = {}) {
  const neg = millimes < 0;
  const abs = Math.abs(Math.round(millimes));
  const dt = Math.floor(abs / 1000);
  const mil = abs % 1000;
  const int = String(dt).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const body = mil ? `${int},${String(mil).padStart(3, '0')}` : int;
  return `${neg ? '−' : opts.sign && millimes > 0 ? '+' : ''}${body} DT`;
}
/** Montant saisi (« 1 250,5 », « 1250.500 ») → millimes ; `null` si illisible. */
export function parseDt(input: string): number | null {
  const s = input.replace(/\s|DT|dt/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,3})?$/.test(s)) return null;
  return Math.round(Number(s) * 1000);
}

/* ------------------------------- Dépenses ------------------------------- */

/** Catégories saisies par l'accueil (charges variables) puis les deux catégories automatiques. */
export const MANUAL_EXPENSE_CATEGORIES = [
  'electricity', 'water', 'gas', 'internet', 'maintenance', 'cleaning', 'equipment', 'supplies', 'marketing', 'insurance', 'taxes', 'other',
] as const;
export const AUTO_EXPENSE_CATEGORIES = ['salary', 'rent'] as const;
export const EXPENSE_CATEGORIES = [...AUTO_EXPENSE_CATEGORIES, ...MANUAL_EXPENSE_CATEGORIES] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type ManualExpenseCategory = (typeof MANUAL_EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  salary: 'Salaires',
  rent: 'Loyer du local',
  electricity: 'Électricité',
  water: 'Eau',
  gas: 'Gaz',
  internet: 'Internet & téléphone',
  maintenance: 'Entretien & réparations',
  cleaning: 'Ménage',
  equipment: 'Matériel',
  supplies: 'Fournitures',
  marketing: 'Publicité',
  insurance: 'Assurance',
  taxes: 'Impôts & taxes',
  other: 'Autre',
};

/** Période couverte par la facture (information : la dépense compte dans le mois choisi). */
export const EXPENSE_PERIODS = ['monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual', 'one_off'] as const;
export type ExpensePeriod = (typeof EXPENSE_PERIODS)[number];
export const EXPENSE_PERIOD_LABEL: Record<ExpensePeriod, string> = {
  monthly: 'Mensuelle', bimonthly: 'Bimestrielle', quarterly: 'Trimestrielle', semiannual: 'Semestrielle', annual: 'Annuelle', one_off: 'Ponctuelle',
};

export const EXPENSE_SOURCES = ['manual', 'salary', 'rent'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

/** Montant d'une dépense, d'un salaire ou d'un loyer : de 1 millime à 2 millions de DT (entier PostgreSQL). */
export const MAX_AMOUNT_MILLIMES = 2_000_000_000;

const iso = z.string();
const nn = z.number().int().nonnegative();
const person = z.object({ id: z.string(), firstName: z.string(), lastName: z.string() }).passthrough();

export const ExpenseSchema = z.object({
  id: z.string(),
  gymId: z.string(),
  gymName: z.string(),
  category: z.enum(EXPENSE_CATEGORIES),
  label: z.string(),
  amountMillimes: nn,
  month: MonthSchema,
  spentOn: z.string(),
  period: z.enum(EXPENSE_PERIODS),
  supplier: z.string(),
  reference: z.string(),
  note: z.string(),
  source: z.enum(EXPENSE_SOURCES),
  /** Salarié concerné (salaires). */
  employee: person.extend({ role: z.string() }).nullable(),
  /** Ligne automatique dont l'administrateur a changé le montant : elle ne suit plus le salaire ou le loyer. */
  overridden: z.boolean(),
  createdBy: person.nullable(),
  createdAt: iso,
  updatedAt: iso,
  /** L'utilisateur connecté peut la modifier ou la supprimer. */
  editable: z.boolean(),
}).passthrough();
export type Expense = z.infer<typeof ExpenseSchema>;

export const CategoryTotalsSchema = z.record(z.string(), nn);
export const ExpenseListSchema = z.object({
  month: MonthSchema,
  gymId: z.string().nullable(),
  totalMillimes: nn,
  byCategory: CategoryTotalsSchema,
  items: z.array(ExpenseSchema),
}).passthrough();
export type ExpenseList = z.infer<typeof ExpenseListSchema>;

export interface ExpenseInput {
  gymId?: string;
  category: ManualExpenseCategory;
  label?: string;
  amountMillimes: number;
  spentOn: string;
  month?: Month;
  period?: ExpensePeriod;
  supplier?: string;
  reference?: string;
  note?: string;
}

/** Salaire mensuel d'un coach ou d'un accueil (`null` : pas encore fixé). */
export const SalarySchema = z.object({
  accountId: z.string(), firstName: z.string(), lastName: z.string(), role: z.enum(['coach', 'backoffice']),
  gymId: z.string(), gymName: z.string(), active: z.boolean(),
  monthlySalaryMillimes: nn.nullable(), updatedAt: iso.nullable(),
}).passthrough();
export type Salary = z.infer<typeof SalarySchema>;

/** Local de la salle : loué (loyer mensuel ajouté chaque mois aux dépenses) ou non. */
export const GymRentSchema = z.object({
  gymId: z.string(), gymName: z.string(), city: z.string(), active: z.boolean(),
  rented: z.boolean(), monthlyRentMillimes: nn.nullable(), updatedAt: iso.nullable(),
}).passthrough();
export type GymRent = z.infer<typeof GymRentSchema>;

/* ------------------------------- Factures et devis ------------------------------- */

/** Taux de TVA en Tunisie (%) : 19 (taux normal), 13, 7, 0 (exonéré). */
export const VAT_RATES = [19, 13, 7, 0] as const;
export type VatRate = (typeof VAT_RATES)[number];

export const DOCUMENT_KINDS = ['invoice', 'quote'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = { invoice: 'Facture', quote: 'Devis' };

export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'cancelled'] as const;
export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'refused'] as const;
export const DOCUMENT_STATUSES = ['draft', 'issued', 'paid', 'cancelled', 'sent', 'accepted', 'refused'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const DOCUMENT_STATUS_LABEL: Record<DocumentStatus, string> = {
  draft: 'Brouillon', issued: 'Émise', paid: 'Payée', cancelled: 'Annulée', sent: 'Envoyé', accepted: 'Accepté', refused: 'Refusé',
};

export const PAYMENT_METHOD_LABEL = { cash: 'Espèces', card_terminal: 'Carte (TPE)', transfer: 'Virement', cheque: 'Chèque', other: 'Autre' } as const;
export const DOCUMENT_PAYMENT_METHODS = ['transfer', 'cash', 'cheque', 'card_terminal', 'other'] as const;
export type DocumentPaymentMethod = (typeof DOCUMENT_PAYMENT_METHODS)[number];

export const DocumentLineSchema = z.object({
  description: z.string(),
  /** Quantité (3 décimales au plus). */
  quantity: z.number().positive(),
  unit: z.string(),
  /** Prix unitaire hors taxes. */
  unitPriceMillimes: nn,
  vatRate: z.number().int(),
  /** Remise sur la ligne, en % (0 à 100). */
  discountPct: z.number().min(0).max(100),
});
export type DocumentLine = z.infer<typeof DocumentLineSchema>;

export interface LineTotals { grossMillimes: number; discountMillimes: number; netMillimes: number; vatMillimes: number; totalMillimes: number }
export interface DocumentTotals {
  /** Somme des lignes avant remise (HT). */
  grossMillimes: number;
  discountMillimes: number;
  /** Total hors taxes, après remise. */
  netMillimes: number;
  vatMillimes: number;
  /** TVA par taux (base HT et montant), pour le pied de facture. */
  vatBreakdown: { rate: number; baseMillimes: number; vatMillimes: number }[];
  /** Timbre fiscal (factures seulement). */
  stampMillimes: number;
  /** Total toutes taxes comprises, timbre inclus. */
  totalMillimes: number;
  lines: LineTotals[];
}

/** Totaux d'une ligne : arrondis au millime, la TVA est calculée sur le montant après remise. */
export function lineTotals(l: Pick<DocumentLine, 'quantity' | 'unitPriceMillimes' | 'vatRate' | 'discountPct'>): LineTotals {
  const gross = Math.round(l.quantity * l.unitPriceMillimes);
  const discount = Math.round((gross * (l.discountPct ?? 0)) / 100);
  const net = gross - discount;
  const vat = Math.round((net * l.vatRate) / 100);
  return { grossMillimes: gross, discountMillimes: discount, netMillimes: net, vatMillimes: vat, totalMillimes: net + vat };
}

/** Totaux d'une facture ou d'un devis. Le timbre fiscal ne s'applique qu'aux factures. */
export function documentTotals(lines: Pick<DocumentLine, 'quantity' | 'unitPriceMillimes' | 'vatRate' | 'discountPct'>[], stampMillimes = 0): DocumentTotals {
  const each = lines.map(lineTotals);
  const byRate = new Map<number, { baseMillimes: number; vatMillimes: number }>();
  lines.forEach((l, i) => {
    const t = each[i]!;
    const r = byRate.get(l.vatRate) ?? { baseMillimes: 0, vatMillimes: 0 };
    r.baseMillimes += t.netMillimes; r.vatMillimes += t.vatMillimes;
    byRate.set(l.vatRate, r);
  });
  const sum = (k: keyof LineTotals) => each.reduce((n, t) => n + t[k], 0);
  const net = sum('netMillimes');
  const vat = sum('vatMillimes');
  const stamp = lines.length ? stampMillimes : 0;
  return {
    grossMillimes: sum('grossMillimes'), discountMillimes: sum('discountMillimes'), netMillimes: net, vatMillimes: vat,
    vatBreakdown: [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([rate, v]) => ({ rate, ...v })),
    stampMillimes: stamp, totalMillimes: net + vat + stamp, lines: each,
  };
}

/** Numéro affiché : « F-2026-0007 » (facture) ou « D-2026-0012 » (devis). */
export const documentNumber = (kind: DocumentKind, year: number, seq: number) => `${kind === 'invoice' ? 'F' : 'D'}-${year}-${String(seq).padStart(4, '0')}`;

/** Identité de l'entreprise imprimée sur les factures et devis. */
export const CompanySchema = z.object({
  legalName: z.string(),
  tradeName: z.string(),
  /** Matricule fiscal (ex. 1234567/A/M/000). */
  taxId: z.string(),
  /** Registre du commerce. */
  registry: z.string(),
  address: z.string(),
  city: z.string(),
  phone: z.string(),
  email: z.string(),
  bank: z.string(),
  /** RIB (20 chiffres) ou IBAN. */
  rib: z.string(),
  defaultVatRate: z.number().int(),
  stampMillimes: nn,
  quoteValidityDays: z.number().int(),
  paymentTermsDays: z.number().int(),
  footer: z.string(),
  updatedAt: iso.nullable(),
}).passthrough();
export type Company = z.infer<typeof CompanySchema>;

export const CustomerSchema = z.object({
  name: z.string(),
  /** Matricule fiscal du client (entreprise) ; vide pour un particulier. */
  taxId: z.string(),
  address: z.string(),
  email: z.string(),
  phone: z.string(),
});
export type Customer = z.infer<typeof CustomerSchema>;

export const FinanceDocumentSchema = z.object({
  id: z.string(),
  kind: z.enum(DOCUMENT_KINDS),
  /** Attribué à la finalisation (factures : émission ; devis : envoi). `null` : brouillon. */
  number: z.string().nullable(),
  status: z.enum(DOCUMENT_STATUSES),
  /** Devis envoyé dont la date de validité est passée. */
  expired: z.boolean(),
  gymId: z.string(),
  gymName: z.string(),
  customer: CustomerSchema,
  issueDate: z.string(),
  /** Facture : échéance de paiement. Devis : valable jusqu'au. */
  dueDate: z.string().nullable(),
  lines: z.array(DocumentLineSchema),
  notes: z.string(),
  grossMillimes: nn, discountMillimes: nn, netMillimes: nn, vatMillimes: nn, stampMillimes: nn, totalMillimes: nn,
  vatBreakdown: z.array(z.object({ rate: z.number(), baseMillimes: nn, vatMillimes: nn })),
  paidAt: z.string().nullable(),
  paymentMethod: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Devis d'origine (facture créée depuis un devis) / facture créée depuis ce devis. */
  sourceQuoteId: z.string().nullable(),
  invoiceId: z.string().nullable(),
  createdBy: person.nullable(),
  createdAt: iso,
  updatedAt: iso,
}).passthrough();
export type FinanceDocument = z.infer<typeof FinanceDocumentSchema>;

export const DocumentListSchema = z.object({
  items: z.array(FinanceDocumentSchema),
  total: nn,
  /** Totaux TTC par statut sur le filtre courant (hors pagination). */
  sums: z.object({ count: nn, totalMillimes: nn, paidMillimes: nn, unpaidMillimes: nn }),
}).passthrough();
export type DocumentList = z.infer<typeof DocumentListSchema>;

export interface DocumentInput {
  kind: DocumentKind;
  gymId: string;
  customer: Customer;
  issueDate: string;
  dueDate?: string | null;
  lines: { description: string; quantity: number; unit?: string; unitPriceMillimes: number; vatRate: number; discountPct?: number }[];
  notes?: string;
}

/* ------------------------------- Tableau de bord financier ------------------------------- */

const MoneyRow = {
  /** Recharges de jetons encaissées. */
  rechargesMillimes: nn,
  /** Factures payées (TTC). */
  invoicesMillimes: nn,
  revenueMillimes: nn,
  expensesMillimes: nn,
  /** Revenus − dépenses (négatif : perte). */
  resultMillimes: z.number().int(),
};

export const FinanceMonthSchema = z.object({ month: MonthSchema, ...MoneyRow, expensesByCategory: CategoryTotalsSchema });
export type FinanceMonth = z.infer<typeof FinanceMonthSchema>;

export const FinanceGymSchema = z.object({
  gymId: z.string(), name: z.string(), city: z.string(),
  /** Mois sélectionné. */
  ...MoneyRow,
  expensesByCategory: CategoryTotalsSchema,
  /** Depuis le début de l'année jusqu'au mois sélectionné inclus. */
  ytd: z.object(MoneyRow),
  /** Les 12 mois de l'année pour cette salle. */
  monthly: z.array(z.object({ month: MonthSchema, revenueMillimes: nn, expensesMillimes: nn, resultMillimes: z.number().int() })),
});
export type FinanceGym = z.infer<typeof FinanceGymSchema>;

export const FinanceSummarySchema = z.object({
  gymId: z.string().nullable(),
  year: z.number().int(),
  month: MonthSchema,
  /** Les 12 mois de l'année (les mois futurs sont à zéro). */
  months: z.array(FinanceMonthSchema),
  /** Mois sélectionné, toutes salles du filtre. */
  current: FinanceMonthSchema,
  previous: FinanceMonthSchema,
  ytd: z.object({ ...MoneyRow, expensesByCategory: CategoryTotalsSchema }),
  byGym: z.array(FinanceGymSchema),
  generatedAt: iso,
}).passthrough();
export type FinanceSummary = z.infer<typeof FinanceSummarySchema>;

/** Marge du mois (résultat / revenus), `null` sans revenus. */
export const margin = (resultMillimes: number, revenueMillimes: number) => (revenueMillimes > 0 ? resultMillimes / revenueMillimes : null);
