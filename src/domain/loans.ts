import type { Book, Loan, LoanPolicy, LoanResult, Reader } from './types.js';

export const DEFAULT_LOAN_POLICY: LoanPolicy = {
  loanLimit: 3,
  loanDays: 14,
  maxRenewals: 2,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export type CheckoutInput = {
  loanId: string;
  book: Book;
  reader: Reader;
  // Выдачи, по которым считаются занятые экземпляры и лимит; возвращённые не учитываются
  loans: readonly Loan[];
  now: Date;
  policy?: LoanPolicy;
};

export function checkoutBook({
  loanId,
  book,
  reader,
  loans,
  now,
  policy = DEFAULT_LOAN_POLICY,
}: CheckoutInput): LoanResult {
  const active = loans.filter((l) => l.returnedAt === null);

  // Нехватка экземпляров проверяется раньше лимита: это свойство книги, а не читателя
  if (availableCopies(book, active) === 0) {
    return { ok: false, code: 'NO_FREE_COPIES' };
  }
  if (active.filter((l) => l.readerId === reader.id).length >= policy.loanLimit) {
    return { ok: false, code: 'LOAN_LIMIT_REACHED' };
  }

  return {
    ok: true,
    loan: {
      id: loanId,
      bookId: book.id,
      readerId: reader.id,
      issuedAt: now,
      dueAt: new Date(now.getTime() + policy.loanDays * DAY_MS),
      returnedAt: null,
      renewalCount: 0,
    },
  };
}

// Свободные экземпляры книги: всего минус невозвращённые выдачи. Если экземпляры списали
// и выдач больше, чем экземпляров, свободных 0, а не минус
export function availableCopies(book: Book, loans: readonly Loan[]): number {
  const issued = loans.filter((l) => l.bookId === book.id && l.returnedAt === null).length;
  return availableCopiesFromCount(book.copies, issued);
}

// То же правило по числу активных выдач. Нужно каталогу: читатель под RLS не видит чужих
// выдач, поэтому хранилище отдаёт число, а не список
export function availableCopiesFromCount(copies: number, active: number): number {
  return Math.max(copies - active, 0);
}

export function returnBook({ loan, now }: { loan: Loan; now: Date }): LoanResult {
  if (loan.returnedAt !== null) {
    return { ok: false, code: 'LOAN_ALREADY_RETURNED' };
  }
  return { ok: true, loan: { ...loan, returnedAt: now } };
}

// Продление: срок сдвигается от текущего dueAt, не от now. Порядок отказов: закрыта,
// просрочена, лимит продлений
export function renewLoan({
  loan,
  now,
  policy = DEFAULT_LOAN_POLICY,
}: {
  loan: Loan;
  now: Date;
  policy?: LoanPolicy;
}): LoanResult {
  if (loan.returnedAt !== null) {
    return { ok: false, code: 'LOAN_ALREADY_RETURNED' };
  }
  if (isOverdue(loan, now)) {
    return { ok: false, code: 'LOAN_OVERDUE' };
  }
  if (loan.renewalCount >= policy.maxRenewals) {
    return { ok: false, code: 'RENEWAL_LIMIT_REACHED' };
  }
  return {
    ok: true,
    loan: {
      ...loan,
      dueAt: new Date(loan.dueAt.getTime() + policy.loanDays * DAY_MS),
      renewalCount: loan.renewalCount + 1,
    },
  };
}

// Просрочена — не возвращена и срок уже прошёл; в сам момент срока просрочки ещё нет
export function isOverdue(loan: Loan, now: Date): boolean {
  return loan.returnedAt === null && now.getTime() > loan.dueAt.getTime();
}
