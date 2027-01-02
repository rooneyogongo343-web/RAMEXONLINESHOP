-- Expand the RAMEX catalogue beyond fashion.
-- Run this migration in the connected Supabase project's SQL Editor.
-- Existing categories are retained; these additions make more product types
-- available to sellers in the category selector and to shoppers in navigation.

insert into public.categories (name, slug, description, is_active) values
  ('Phones & Tablets', 'phones-tablets', 'Mobile phones, tablets and related devices.', true),
  ('Computers & Accessories', 'computers-accessories', 'Laptops, desktops, peripherals and computer accessories.', true),
  ('TV, Audio & Cameras', 'tv-audio-cameras', 'Televisions, speakers, headphones and cameras.', true),
  ('Shoes & Bags', 'shoes-bags', 'Footwear, handbags, backpacks and travel bags.', true),
  ('Furniture', 'furniture', 'Home, office and outdoor furniture.', true),
  ('Kitchen & Dining', 'kitchen-dining', 'Cookware, appliances, utensils and dining essentials.', true),
  ('Groceries & Food', 'groceries-food', 'Packaged foods, pantry items and everyday groceries.', true),
  ('Health & Wellness', 'health-wellness', 'Personal wellness, care and non-prescription health essentials.', true),
  ('Toys & Games', 'toys-games', 'Children toys, board games and entertainment.', true),
  ('Sports & Outdoors', 'sports-outdoors', 'Sports equipment, fitness gear and outdoor accessories.', true),
  ('Books & Stationery', 'books-stationery', 'Books, school supplies and office stationery.', true),
  ('Automotive', 'automotive', 'Vehicle accessories, care products and parts.', true),
  ('Tools & Hardware', 'tools-hardware', 'Hand tools, power tools and hardware supplies.', true),
  ('Agriculture & Garden', 'agriculture-garden', 'Farm inputs, gardening tools and garden supplies.', true),
  ('Pet Supplies', 'pet-supplies', 'Pet food, accessories and care products.', true),
  ('Office Supplies', 'office-supplies', 'Office equipment, furniture and workplace essentials.', true)
on conflict (slug) do update
set name = excluded.name,
    description = excluded.description,
    is_active = true;
