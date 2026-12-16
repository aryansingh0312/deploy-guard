
export interface ConnectedAccount {
    provider: string;
    type: string;
}

export interface AccountProfile {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    createdAt: Date;
    accounts: ConnectedAccount[];
}
