import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Product } from './products.schema';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(@InjectModel(Product.name) private productModel: Model<Product>) {}

  async addProduct(name: string, price: number, category: string) {
    try {
      
      const existingProduct = await this.productModel.findOne({ name });
      if (existingProduct) {
        this.logger.warn(`Product already exists: ${name}`);
        throw new BadRequestException(`Mahsulot allaqachon mavjud: ${name}`);
      }

      // Validate inputs
      if (!name || name.trim().length < 2) {
        throw new BadRequestException('Mahsulot nomi kamida 2 ta belgidan iborat bolishi kerak');
      }

      if (price <= 0) {
        throw new BadRequestException('Narx musbat bolishi kerak');
      }

      if (!category || category.trim().length < 2) {
        throw new BadRequestException('Kategoriya kamida 2 ta belgidan iborat bolishi kerak');
      }

      const product = await this.productModel.create({ 
        name: name.trim(), 
        price, 
        category: category.toLowerCase().trim() 
      });

      this.logger.log(`Product created: ${name} (ID: ${product._id})`);
      return product;
    } catch (error) {
      this.logger.error(`Error adding product: ${name}`, error);
      throw error;
    }
  }

  async getAll() {
    try {
      const products = await this.productModel.find().sort({ category: 1, name: 1 });
      this.logger.log(`Retrieved ${products.length} products`);
      return products;
    } catch (error) {
      this.logger.error('Error fetching all products', error);
      throw error;
    }
  }

  async getByCategory(category: string) {
    try {
      if (!category) {
        return [];
      }

      const products = await this.productModel
        .find({ category: category.toLowerCase().trim() })
        .sort({ name: 1 });

      this.logger.log(`Retrieved ${products.length} products in category: ${category}`);
      return products;
    } catch (error) {
      this.logger.error(`Error fetching products by category: ${category}`, error);
      throw error;
    }
  }

  async getByName(name: string) {
    try {
      if (!name) {
        return null;
      }

      const product = await this.productModel.findOne({ name: name.trim() });

      if (!product) {
        this.logger.warn(`Product not found: ${name}`);
        return null;
      }

      return product;
    } catch (error) {
      this.logger.error(`Error fetching product by name: ${name}`, error);
      throw error;
    }
  }

  async getById(id: string) {
    try {
      if (!id) {
        return null;
      }

      
      if (!Types.ObjectId.isValid(id)) {
        this.logger.warn(`Invalid product ID: ${id}`);
        return null;
      }

      const product = await this.productModel.findById(id);

      if (!product) {
        this.logger.warn(`Product not found with ID: ${id}`);
        return null;
      }

      return product;
    } catch (error) {
      this.logger.error(`Error fetching product by ID: ${id}`, error);
      throw error;
    }
  }

  async updateProduct(id: string, updates: Partial<{ name: string; price: number; category: string }>) {
    try {
      if (!Types.ObjectId.isValid(id)) {
        throw new BadRequestException('Notogri mahsulot ID');
      }

      // Validate updates
      if (updates.name && updates.name.trim().length < 2) {
        throw new BadRequestException('Mahsulot nomi kamida 2 ta belgidan iborat bolishi kerak');
      }

      if (updates.price !== undefined && updates.price <= 0) {
        throw new BadRequestException('Narx musbat bolishi kerak');
      }

      if (updates.category && updates.category.trim().length < 2) {
        throw new BadRequestException('Kategoriya kamida 2 ta belgidan iborat bo\'lishi kerak');
      }

      
      const cleanUpdates: any = {};
      if (updates.name) cleanUpdates.name = updates.name.trim();
      if (updates.price) cleanUpdates.price = updates.price;
      if (updates.category) cleanUpdates.category = updates.category.toLowerCase().trim();

      const product = await this.productModel.findByIdAndUpdate(
        id,
        cleanUpdates,
        { new: true }
      );

      if (!product) {
        throw new NotFoundException('Mahsulot topilmadi');
      }

      this.logger.log(`Product updated: ${product.name} (ID: ${id})`);
      return product;
    } catch (error) {
      this.logger.error(`Error updating product: ${id}`, error);
      throw error;
    }
  }

  async deleteProduct(id: string) {
    try {
      if (!Types.ObjectId.isValid(id)) {
        throw new BadRequestException('Notogri mahsulot ID');
      }

      const product = await this.productModel.findByIdAndDelete(id);

      if (!product) {
        throw new NotFoundException('Mahsulot topilmadi');
      }

      this.logger.log(`Product deleted: ${product.name} (ID: ${id})`);
      return product;
    } catch (error) {
      this.logger.error(`Error deleting product: ${id}`, error);
      throw error;
    }
  }

  async deleteByName(name: string) {
    try {
      const product = await this.productModel.findOneAndDelete({ name: name.trim() });

      if (!product) {
        throw new NotFoundException('Mahsulot topilmadi');
      }

      this.logger.log(`Product deleted: ${name}`);
      return product;
    } catch (error) {
      this.logger.error(`Error deleting product by name: ${name}`, error);
      throw error;
    }
  }

  async getCategories() {
    try {
      const categories = await this.productModel.distinct('category');
      this.logger.log(`Retrieved ${categories.length} categories`);
      return categories;
    } catch (error) {
      this.logger.error('Error fetching categories', error);
      throw error;
    }
  }

  async getProductCount() {
    try {
      const count = await this.productModel.countDocuments();
      return count;
    } catch (error) {
      this.logger.error('Error counting products', error);
      throw error;
    }
  }

  async searchProducts(query: string) {
    try {
      if (!query || query.trim().length < 2) {
        return [];
      }

      const products = await this.productModel.find({
        $or: [
          { name: { $regex: query.trim(), $options: 'i' } },
          { category: { $regex: query.trim(), $options: 'i' } }
        ]
      }).sort({ name: 1 });

      this.logger.log(`Search for "${query}" returned ${products.length} results`);
      return products;
    } catch (error) {
      this.logger.error(`Error searching products: ${query}`, error);
      throw error;
    }
  }

  async clearAllProducts() {
    try {
      const result = await this.productModel.deleteMany({});
      this.logger.warn(`All products cleared: ${result.deletedCount} deleted`);
      return result;
    } catch (error) {
      this.logger.error('Error clearing all products', error);
      throw error;
    }
  }
}