/** A binary min-heap of numbers keyed by a priority. Ties keep insertion order, so a search is deterministic. */
export class MinHeap {
    private readonly priorities: number[] = [];
    private readonly orders: number[] = [];
    private readonly values: number[] = [];
    private next = 0;

    get size(): number {
        return this.values.length;
    }

    push(value: number, priority: number): void {
        this.values.push(value);
        this.priorities.push(priority);
        this.orders.push(this.next++);
        this.up(this.values.length - 1);
    }

    /** The value with the lowest priority. Undefined when the heap is empty. */
    pop(): number | undefined {
        if (this.values.length === 0) return undefined;
        const top = this.values[0];
        const last = this.values.length - 1;
        this.swap(0, last);
        this.values.pop();
        this.priorities.pop();
        this.orders.pop();
        this.down(0);
        return top;
    }

    private less(a: number, b: number): boolean {
        return this.priorities[a] < this.priorities[b] || (this.priorities[a] === this.priorities[b] && this.orders[a] < this.orders[b]);
    }

    private swap(a: number, b: number): void {
        const value = this.values[a];
        this.values[a] = this.values[b];
        this.values[b] = value;
        const priority = this.priorities[a];
        this.priorities[a] = this.priorities[b];
        this.priorities[b] = priority;
        const order = this.orders[a];
        this.orders[a] = this.orders[b];
        this.orders[b] = order;
    }

    private up(i: number): void {
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (!this.less(i, parent)) return;
            this.swap(i, parent);
            i = parent;
        }
    }

    private down(i: number): void {
        const n = this.values.length;
        for (;;) {
            const left = 2 * i + 1;
            const right = left + 1;
            let smallest = i;
            if (left < n && this.less(left, smallest)) smallest = left;
            if (right < n && this.less(right, smallest)) smallest = right;
            if (smallest === i) return;
            this.swap(i, smallest);
            i = smallest;
        }
    }
}
