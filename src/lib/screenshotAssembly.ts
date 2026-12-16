import type { CardReading } from './cardReader';
import { codeKey } from './ocrText';
import type { ExtractedCourse } from './screenshotImport';

export type ScreenshotItem =
  | { kind: 'day'; date: string }
  | { kind: 'card'; card: CardReading };

export interface ScreenshotReading {
  name: string;
  /** Day separators and cards, from top to bottom. */
  items: ScreenshotItem[];
}

export interface AssembledCourse {
  course: ExtractedCourse;
  sources: string[];
}

/** Readable order of a card cut by the screenshot: enough to complete a known run. */
export interface PartialOrder {
  code: string;
  completedAt: string;
  /** Empty when no screenshot tells the day. */
  date: string;
  distanceKm: number | null;
  gain: number | null;
}

export interface AssembledScreenshots {
  courses: AssembledCourse[];
  /** Orders seen on a cut card that no other screenshot completes. */
  incompleteCodes: string[];
  partialOrders: PartialOrder[];
}

/** Cards of one screenshot belonging to the same day. */
interface DayGroup {
  name: string;
  date: string | null;
  cards: CardReading[];
}

interface WholeCard {
  orders: CardReading['orders'];
  distanceKm: number | null;
  gain: number | null;
  pay: CardReading['pay'];
  groups: number[];
}

const identityOf = (order: CardReading['orders'][number]) =>
  `${codeKey(order.code)}|${order.completedAt}`;

const isSameCode = (left: string, right: string | null) =>
  right !== null && codeKey(left) === codeKey(right);

function splitByDay(readings: ScreenshotReading[]): DayGroup[] {
  return readings.flatMap(({ name, items }) => {
    const groups: DayGroup[] = [{ name, date: null, cards: [] }];
    for (const item of items) {
      if (item.kind === 'day') groups.push({ name, date: item.date, cards: [] });
      else groups[groups.length - 1].cards.push(item.card);
    }
    return groups.filter(({ cards }) => cards.length > 0);
  });
}

/** Joins the top half of a card with its bottom half seen on another screenshot. */
function joinHalves(groups: DayGroup[]): WholeCard[] {
  const all = groups.flatMap((group, index) =>
    group.cards.map((card) => ({ card, index }))
  );
  const whole: WholeCard[] = [];
  const tops = all.filter(({ card }) => card.hasHeader && !card.hasFooter);
  const bottoms = all.filter(
    ({ card }) => !card.hasHeader && card.hasFooter && card.orders.length > 0
  );

  for (const { card, index } of all) {
    if (card.hasHeader && card.hasFooter) whole.push({ ...card, groups: [index] });
  }
  for (const top of tops) {
    const bottom = bottoms.find(({ card, index }) => {
      const sameDay =
        groups[index].date === null ||
        groups[top.index].date === null ||
        groups[index].date === groups[top.index].date;
      return (
        sameDay &&
        card.orders.some(
          (order) =>
            order.code !== '' &&
            (isSameCode(order.code, top.card.cutCode) ||
              top.card.orders.some((other) => identityOf(other) === identityOf(order)))
        )
      );
    });
    if (!bottom) continue;
    const known = new Set(top.card.orders.map(identityOf));
    whole.push({
      orders: [
        ...top.card.orders,
        ...bottom.card.orders.filter((order) => !known.has(identityOf(order))),
      ],
      distanceKm: top.card.distanceKm,
      gain: top.card.gain,
      pay: top.card.pay,
      groups: [top.index, bottom.index],
    });
  }
  return whole;
}

/** A day spans several screenshots: shared orders carry the date from one to the next. */
function resolveDates(groups: DayGroup[], cards: WholeCard[]): (string | null)[] {
  const parent = groups.map((_, index) => index);
  const find = (index: number): number =>
    parent[index] === index ? index : (parent[index] = find(parent[index]));
  const link = (left: number, right: number) => {
    parent[find(left)] = find(right);
  };

  const firstSeen = new Map<string, number>();
  groups.forEach((group, index) => {
    for (const order of group.cards.flatMap(({ orders }) => orders)) {
      if (order.code === '') continue;
      const seen = firstSeen.get(identityOf(order));
      if (seen === undefined) firstSeen.set(identityOf(order), index);
      else link(index, seen);
    }
  });
  for (const card of cards) {
    if (card.groups.length === 2) link(card.groups[0], card.groups[1]);
  }
  // An order cut at the bottom of a screenshot usually opens the next one.
  groups.forEach((group, index) => {
    for (const { cutCode } of group.cards) {
      if (cutCode === null) continue;
      const matches = new Set(
        groups.flatMap((other, otherIndex) =>
          otherIndex !== index &&
          other.cards.some(
            (card) =>
              isSameCode(cutCode, card.cutCode) ||
              card.orders.some((order) => isSameCode(order.code, cutCode))
          )
            ? [find(otherIndex)]
            : []
        )
      );
      // Codes are reused over the months: ambiguous matches prove nothing.
      if (matches.size === 1) link(index, [...matches][0]);
    }
  });

  const dates = new Map<number, Set<string>>();
  groups.forEach(({ date }, index) => {
    if (date === null) return;
    dates.set(find(index), (dates.get(find(index)) ?? new Set()).add(date));
  });
  return groups.map(({ date }, index) => {
    const linked = dates.get(find(index));
    return date ?? (linked?.size === 1 ? [...linked][0] : null);
  });
}

const isUnknown = (value: string) => value === '' || /\binconnue?\b/i.test(value);

/** The courier app fills a run progressively: keep its most complete state. */
function completeness(course: ExtractedCourse): number {
  return (
    [course.restaurant, course.restaurantAddress, course.deliveryAddress].filter(
      (value) => !isUnknown(value)
    ).length * 10 +
    (course.distanceKm ? 5 : 0) +
    (course.gain !== null ? 1 : 0)
  );
}

function isBetter(next: ExtractedCourse, current: ExtractedCourse): boolean {
  const difference = completeness(next) - completeness(current);
  return difference !== 0 ? difference > 0 : (next.gain ?? 0) > (current.gain ?? 0);
}

function getEarliest(time: string, other: string | undefined): string {
  return other && (!time || other < time) ? other : time;
}

export function assembleScreenshots(
  readings: ScreenshotReading[],
  fallbackDate: string
): AssembledScreenshots {
  const groups = splitByDay(readings);
  const cards = joinHalves(groups);
  const dates = resolveDates(groups, cards);
  const byIdentity = new Map<string, AssembledCourse>();

  cards.forEach((card, cardIndex) => {
    const type: ExtractedCourse['type'] =
      card.orders.length === 1 ? 'Simple' : card.orders.length === 2 ? 'Double' : 'Triple';
    const date = dates[card.groups[0]] ?? dates[card.groups[1]] ?? fallbackDate;
    const sources = card.groups.map((index) => groups[index].name);

    card.orders.forEach((order, orderIndex) => {
      const course: ExtractedCourse = {
        ...order,
        date,
        type,
        distanceKm: card.distanceKm,
        gain: card.gain,
        pay: card.pay,
      };
      const identity = order.code
        ? `${date}|${order.code}`
        : `unreadable|${cardIndex}|${orderIndex}`;
      const existing = byIdentity.get(identity);
      byIdentity.set(identity, {
        course: {
          ...(existing && !isBetter(course, existing.course) ? existing.course : course),
          // The courier app sometimes changes a time afterwards: the earliest one is kept.
          completedAt: getEarliest(course.completedAt, existing?.course.completedAt),
        },
        sources: [...new Set([...(existing?.sources ?? []), ...sources])],
      });
    });
  });

  const complete = new Set([...byIdentity.values()].map(({ course }) => codeKey(course.code)));
  const incomplete = groups
    .flatMap((group) => group.cards)
    .flatMap((card) => [card.cutCode, ...card.orders.map(({ code }) => code)])
    .filter((code): code is string => !!code && !complete.has(codeKey(code)));
  const assembled = new Set(cards.flatMap(({ orders }) => orders.map(identityOf)));
  const partialOrders = groups.flatMap((group, index) =>
    group.cards.flatMap((card) =>
      card.orders
        .filter((order) => order.code !== '' && !assembled.has(identityOf(order)))
        .map(({ code, completedAt }) => ({
          code,
          completedAt,
          date: dates[index] ?? '',
          distanceKm: card.distanceKm,
          gain: card.gain,
        }))
    )
  );
  return {
    partialOrders,
    courses: [...byIdentity.values()],
    incompleteCodes: [
      ...new Map(incomplete.map((code) => [codeKey(code), code])).values(),
    ],
  };
}
