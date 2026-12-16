export interface ProductVariant {
	key: string;
	label: string;
	zohoItemId?: string;
	sku?: string;
	price: number;
	stock: number;
	image?: string;
	subtitle?: string;
	coaFile?: string;
	cost?: number;
	status?: 'published' | 'draft' | 'inactive' | 'stock-out';
}

export interface Product {
	id: string;
	slug: string;
	zohoItemId?: string;
	sku?: string;
	name: string;
	subtitle?: string;
	description: string;
	details?: string;
	ingredients?: string;
	icons?: string[];
	price: number;
	stock: number;
	image: string;
	category: string;
	mg?: string;
	purity?: string;
	coaFile?: string;
	status?: 'published' | 'draft' | 'inactive' | 'stock-out';
	displayOrder?: number;
	cost?: number;
	supplier?: string;
	supplierSku?: string;
	reorderPoint?: number;
	reorderQuantity?: number;
	variants?: ProductVariant[];
	// Variant columns from Google Sheet (for stock decrement)
	price_1?: number;
	mg_1?: string;
	stock_1?: number;
	price_2?: number;
	mg_2?: string;
	stock_2?: number;
}

export type PromoCodeKind = 'affiliate' | 'promo' | 'general';

export interface PromoCode {
	code: string;
	discount: number; // percentage, e.g., 10 for 10%
	/** Dashboard grouping. Older rows infer this value from affiliate and date fields. */
	kind?: PromoCodeKind;
	/** Inclusive promotion start date in YYYY-MM-DD format (Vancouver time). */
	startDate?: string;
	/** Inclusive promotion end date in YYYY-MM-DD format (Vancouver time). */
	endDate?: string;
	minimumSubtotal?: number;
	freeShipping?: boolean;
	/** Product IDs eligible for the discount. Empty/omitted means all products. */
	productIds?: string[];
	/** Product-specific percentages. When present, these products use their own rate. */
	productDiscounts?: Record<string, number>;
	/** Display name used in affiliate payout reports. */
	affiliateName?: string;
	/** Verified dashboard login email allowed to view this affiliate's payouts. */
	affiliateLoginEmail?: string;
	/** Percentage of discounted merchandise revenue owed to the affiliate. */
	commissionPercentage?: number;
	/** Shared printed-card offer: one redemption per customer email across all card codes. */
	businessCardPromo?: boolean;
	/** Operator-facing explanation stored with the promo row. */
	notes?: string;
	active: boolean;
}

export interface PromotionTier {
	minimumOrderAmount: number;
	discountPercentage: number;
	promoCode: string;
	displayOrder: number;
}

export interface PromotionCampaign {
	id: string;
	title: string;
	subtitle?: string;
	message?: string;
	backgroundImage?: string;
	active: boolean;
	displayOrder: number;
	startDate?: string;
	endDate?: string;
	tiers: PromotionTier[];
}

export interface CartItem extends Product {
	quantity: number;
}
