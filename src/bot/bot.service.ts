import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Telegraf, Markup, Scenes, session } from 'telegraf';
import { ProductsService } from '../products/products.service';
import { OrdersService } from '../orders/orders.service';

interface CartItem {
  product: string;
  quantity: number;
  price: number;
}

interface OrderState {
  phone?: string;
  address?: string;
}

interface ProductState {
  name?: string;
  price?: number;
  category?: string;
  description?: string;
  image?: string;
}

interface BotContext extends Scenes.WizardContext {
  session: any;
}

enum OrderStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  DELIVERED = 'delivered'
}

@Injectable()
export class BotService implements OnModuleInit, OnModuleDestroy {
  private bot: Telegraf<BotContext>;
  private readonly logger = new Logger(BotService.name);
  private carts = new Map<number, CartItem[]>();
  private readonly MAIN_ADMIN_USERNAME = 'Ab_du_2004'; // Sizning username
  private mainAdminId: number | null = null;
  private readonly MAX_CART_ITEMS = 50;
  private readonly MAX_QUANTITY_PER_ITEM = 99;

  constructor(
    private productsService: ProductsService,
    private ordersService: OrdersService,
  ) {
    const botToken = process.env.BOT_TOKEN;
    if (!botToken) {
      throw new Error('BOT_TOKEN is not defined in environment variables');
    }
    this.bot = new Telegraf<BotContext>(botToken);
  }

  async onModuleInit() {
    try {
      await this.initializeDemoProducts();
      await this.setupBot();
      this.logger.log('Bot successfully initialized and launched');
    } catch (error) {
      this.logger.error('Failed to initialize bot', error);
      throw error;
    }
  }

  onModuleDestroy() {
    this.bot.stop();
    this.logger.log('Bot stopped');
  }

  private async initializeDemoProducts() {
    try {
      const existingProducts = await this.productsService.getAll();
      
      if (existingProducts.length > 0) {
        this.logger.log(`Products already exist (${existingProducts.length}), skipping demo initialization`);
        return;
      }

      const demoProducts = [
        
        { name: 'Burger', price: 25000, category: 'fastfood' },
        { name: 'Cheeseburger', price: 30000, category: 'fastfood' },
        { name: 'Double Burger', price: 45000, category: 'fastfood' },
        { name: 'Chicken Burger', price: 28000, category: 'fastfood' },
        { name: 'Hot Dog', price: 15000, category: 'fastfood' },
        { name: 'Lavash', price: 20000, category: 'fastfood' },
        { name: 'Shaurma', price: 22000, category: 'fastfood' },
        { name: 'Free kartoshka', price: 12000, category: 'fastfood' },
        
        // Ichimliklar
        { name: 'Coca Cola 0.5L', price: 8000, category: 'ichimlik' },
        { name: 'Fanta 0.5L', price: 8000, category: 'ichimlik' },
        { name: 'Sprite 0.5L', price: 8000, category: 'ichimlik' },
        { name: 'Suv 0.5L', price: 3000, category: 'ichimlik' },
        { name: 'Choy', price: 5000, category: 'ichimlik' },
        { name: 'Kofe', price: 10000, category: 'ichimlik' },
        { name: 'Cappuccino', price: 15000, category: 'ichimlik' },
        { name: 'Fresh', price: 12000, category: 'ichimlik' },
        
        // Desertlar
        { name: 'Donut', price: 8000, category: 'desert' },
        { name: 'Pirojnoe', price: 12000, category: 'desert' },
        { name: 'Muzqaymoq', price: 10000, category: 'desert' },
        { name: 'Shokolad tort', price: 35000, category: 'desert' },
        
        // Pitsa
        { name: 'Margarita Pitsa', price: 45000, category: 'pitsa' },
        { name: 'Pepperoni Pitsa', price: 55000, category: 'pitsa' },
        { name: 'Tovuqli Pitsa', price: 50000, category: 'pitsa' },
        { name: 'Four Cheese Pitsa', price: 60000, category: 'pitsa' },
      ];

      for (const product of demoProducts) {
        try {
          await this.productsService.addProduct(
            product.name,
            product.price,
            product.category
          );
        } catch (error) {
          this.logger.warn(`Failed to add demo product ${product.name}:`, error);
        }
      }

      this.logger.log(`✅ ${demoProducts.length} ta demo mahsulot qo'shildi`);
    } catch (error) {
      this.logger.error('Error initializing demo products', error);
    }
  }

  private async setupBot() {
    
    const addProductWizard = new Scenes.WizardScene<BotContext>(
      'ADD_PRODUCT_SCENE',
    
      async (ctx) => {
        await ctx.reply(
          '🆕 Mahsulot qoshish\n\nMahsulot nomini kiriting:',
          Markup.keyboard([['❌ Bekor qilish']]).resize()
        );
        return ctx.wizard.next();
      },
      
      async (ctx) => {
        if (this.isCancel(ctx)) return this.cancelScene(ctx);
        
        const name = this.getText(ctx);
        if (!name || name.length < 2) {
          await ctx.reply('❗ Mahsulot nomi kamida 2 ta belgidan iborat bolishi kerak:');
          return;
        }
        
        if (!ctx.scene.session.state) ctx.scene.session.state = {};
        (ctx.scene.session.state as ProductState).name = name;
        
        await ctx.reply('💰 Mahsulot narxini kiriting (somda):');
        return ctx.wizard.next();
      },
      
      async (ctx) => {
        if (this.isCancel(ctx)) return this.cancelScene(ctx);
        
        const priceText = this.getText(ctx);
        const price = Number(priceText);
        
        if (isNaN(price) || price <= 0) {
          await ctx.reply('❗ Iltimos, to\'g\'ri narx kiriting (musbat son):');
          return;
        }
        
        (ctx.scene.session.state as ProductState).price = price;
        
        await ctx.reply('📂 Kategoriyani kiriting:\n(masalan: fastfood, ichimlik, desert, pitsa)');
        return ctx.wizard.next();
      },
      
      async (ctx) => {
        if (this.isCancel(ctx)) return this.cancelScene(ctx);
        
        const category = this.getText(ctx)?.toLowerCase();
        if (!category || category.length < 2) {
          await ctx.reply('❗ Kategoriya kamida 2 ta belgidan iborat bolishi kerak:');
          return;
        }
        
        const state = ctx.scene.session.state as ProductState;
        state.category = category;
        
        try {
          const newProduct = await this.productsService.addProduct(
            state.name!,
            state.price!,
            state.category!
          );
          
          await ctx.reply(
            `✅ Mahsulot muvaffaqiyatli qo'shildi!\n\n` +
            `📦 ${state.name}\n` +
            `💰 ${state.price?.toLocaleString('uz-UZ')} so'm\n` +
            `📂 ${state.category}`,
            this.getMainKeyboard(ctx.from!.id)
          );
          
          this.logger.log(`Product added: ${state.name} by admin ${ctx.from!.id}`);
        } catch (error) {
          this.logger.error('Error adding product', error);
          await ctx.reply('❌ Xatolik yuz berdi. Qaytadan urinib koring.');
        }
        
        return ctx.scene.leave();
      }
    );

    
    const orderWizard = new Scenes.WizardScene<BotContext>(
      'ORDER_WIZARD_SCENE',
      
      async (ctx) => {
        const cart = this.carts.get(ctx.from!.id);
        if (!cart || cart.length === 0) {
          await ctx.reply('❌ Savatchangiz bosh!', this.getMainKeyboard(ctx.from!.id));
          return ctx.scene.leave();
        }
        
        await ctx.reply(
          '📦 Buyurtmani rasmiylashtirish\n\n📞 Telefon raqamingizni yuboring:',
          Markup.keyboard([
            [Markup.button.contactRequest('📱 Telefon yuborish')],
            ['❌ Bekor qilish']
          ]).oneTime().resize()
        );
        return ctx.wizard.next();
      },
      
      async (ctx) => {
        if (this.isCancel(ctx)) return this.cancelScene(ctx);
        
        if (!ctx.message || !('contact' in ctx.message)) {
          await ctx.reply('❗ Iltimos, "📱 Telefon yuborish" tugmasini bosing!');
          return;
        }
        
        if (!ctx.scene.session.state) ctx.scene.session.state = {};
        (ctx.scene.session.state as OrderState).phone = ctx.message.contact.phone_number;
        
        await ctx.reply(
          '📍 Yetkazib berish manzilini kiriting:',
          Markup.keyboard([['❌ Bekor qilish']]).resize()
        );
        return ctx.wizard.next();
      },
      
      async (ctx) => {
        if (this.isCancel(ctx)) return this.cancelScene(ctx);
        
        const address = this.getText(ctx);
        if (!address || address.length < 5) {
          await ctx.reply('❗ Iltimos, toliq manzil kiriting (kamida 5 ta belgi):');
          return;
        }
        
        const state = ctx.scene.session.state as OrderState;
        state.address = address;
        const cart = this.carts.get(ctx.from!.id) || [];
        
        if (cart.length === 0) {
          await ctx.reply('❌ Savatcha bosh!', this.getMainKeyboard(ctx.from!.id));
          return ctx.scene.leave();
        }
        
        const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        
        try {
          const order = await this.ordersService.createOrder(
            ctx.from!.id,
            ctx.from!.first_name || 'Foydalanuvchi',
            cart.map(item => `${item.product} (x${item.quantity})`),
            total,
            state.phone!
          );
          
          await this.sendOrderToAdmins(order, address, cart, ctx.from!);
          
          this.carts.delete(ctx.from!.id);
          
          await ctx.reply(
            '✅ Buyurtma qabul qilindi!\n\n' +
            `📝 Buyurtma raqami: #${order.id}\n` +
            `💰 Jami: ${total.toLocaleString('uz-UZ')} so'm\n\n` +
            'Tez orada siz bilan boglanamiz!',
            this.getMainKeyboard(ctx.from!.id)
          );
          
          this.logger.log(`Order #${order.id} created by user ${ctx.from!.id}`);
        } catch (error) {
          this.logger.error('Error creating order', error);
          await ctx.reply(
            '❌ Buyurtma yaratishda xatolik yuz berdi.\nIltimos, qaytadan urinib koring.',
            this.getMainKeyboard(ctx.from!.id)
          );
        }
        
        return ctx.scene.leave();
      }
    );

    const stage = new Scenes.Stage<BotContext>([addProductWizard, orderWizard]);
    
    this.bot.use(session());
    this.bot.use(stage.middleware());
    
    // Error handling middleware
    this.bot.catch((err, ctx) => {
      this.logger.error(`Bot error for user ${ctx.from?.id}`, err);
      ctx.reply('❌ Xatolik yuz berdi. Iltimos, qaytadan urinib koring.');
    });
    
    this.registerHandlers();
    
    await this.bot.launch();
  }

  private registerHandlers() {
    
    this.bot.start(async (ctx) => {
      const username = ctx.from?.username;
      const userId = ctx.from!.id;
      const firstName = ctx.from?.first_name || 'Foydalanuvchi';
      
      
      if (username === this.MAIN_ADMIN_USERNAME) {
        this.mainAdminId = userId;
        this.logger.log(`🔐 Main Admin detected: @${username} (ID: ${userId})`);
        
        await ctx.reply(
          `👑 Xush kelibsiz, Admin!\n\n` +
          `Siz asosiy admin sifatida tizimga kiritilgansiz.\n` +
          `Barcha buyurtmalar sizga keladi.`,
          this.getMainKeyboard(userId)
        );
        return;
      }
      
      
      await ctx.reply(
        `🍔 Xush kelibsiz, ${firstName}!\n\n` +
        'Buyurtma berish uchun menyu bo\'limiga o\'ting.',
        this.getMainKeyboard(userId)
      );
    });

    
    this.bot.command('help', async (ctx) => {
      const isAdmin = this.isAdmin(ctx.from!.id);
      
      let helpText = '📖 Yordam\n\n';
      
      if (isAdmin) {
        helpText += '👑 ADMIN PANEL\n';
        helpText += '➕ Mahsulot qoshish - Yangi mahsulot\n';
        helpText += '📋 Buyurtmalar - Barcha buyurtmalar\n';
        helpText += '📊 Statistika - Bot statistikasi\n\n';
      }
      
      helpText += '📋 Menu - Mahsulotlar royxati\n';
      helpText += '🛒 Savatcha - Savatchangizni korish\n';
      helpText += '📦 Buyurtma berish - Buyurtma rasmiylashtirish\n';
      helpText += '🗑 Savatchani tozalash - Savatchani boshatish';
      
      await ctx.reply(helpText);
    });
    
    
    this.bot.hears('📋 Menu', async (ctx) => {
      await this.handleMenu(ctx);
    });
    
    
    this.bot.hears('🛒 Savatcha', async (ctx) => {
      await this.handleCart(ctx);
    });
    
    
    this.bot.hears('🗑 Savatchani tozalash', async (ctx) => {
      const cart = this.carts.get(ctx.from!.id);
      if (!cart || cart.length === 0) {
        return ctx.reply('❌ Savatcha allaqachon bosh!', this.getMainKeyboard(ctx.from!.id));
      }
      this.carts.delete(ctx.from!.id);
      await ctx.reply('✅ Savatcha tozalandi!', this.getMainKeyboard(ctx.from!.id));
    });
    
    
    this.bot.hears('◀️ Orqaga', async (ctx) => {
      await ctx.reply(
        '🏠 Asosiy menyu',
        this.getMainKeyboard(ctx.from!.id)
      );
    });
    
    
    this.bot.hears('📦 Buyurtma berish', async (ctx) => {
      const cart = this.carts.get(ctx.from!.id);
      
      if (!cart || cart.length === 0) {
        return ctx.reply(
          '❌ Savatchangiz bosh!\n\nAvval mahsulot qoshing.',
          this.getMainKeyboard(ctx.from!.id)
        );
      }
      
      await ctx.scene.enter('ORDER_WIZARD_SCENE');
    });

    
    this.bot.hears('➕ Mahsulot qo\'shish', async (ctx) => {
      if (!this.isAdmin(ctx.from!.id)) {
        return; 
      }
      await ctx.scene.enter('ADD_PRODUCT_SCENE');
    });

    
    this.bot.hears('📋 Buyurtmalar', async (ctx) => {
      if (!this.isAdmin(ctx.from!.id)) {
        return; 
      }
      await this.handleAdminOrders(ctx);
    });

    
    this.bot.hears('📊 Statistika', async (ctx) => {
      if (!this.isAdmin(ctx.from!.id)) {
        return;
      }
      await this.handleAdminStats(ctx);
    });

    
    this.bot.on('callback_query', async (ctx) => {
      await this.handleCallbacks(ctx);
    });

    
    this.bot.on('text', async (ctx, next) => {
      const text = this.getText(ctx);
      if (!text) return next();
      
      
      if (text.startsWith('/') || text.startsWith('❌') || text.startsWith('◀️')) {
        return next();
      }
      
      try {
        const products = await this.productsService.getByCategory(text);
        
        if (products.length > 0) {
          const buttons = products.map(p => {
            const productId = p.id || p._id?.toString() || p.name;
            return [
              Markup.button.callback(
                `${p.name} - ${p.price.toLocaleString('uz-UZ')} so'm`,
                `buy_${productId}`
              )
            ];
          });
          
          return ctx.reply(
            `📂 ${text}\n\nMahsulotni tanlang:`,
            Markup.inlineKeyboard(buttons)
          );
        }
      } catch (error) {
        this.logger.error('Error fetching products by category', error);
      }
      
      return next();
    });
  }

  private async handleCallbacks(ctx: any) {
    const data = ctx.callbackQuery?.data;
    if (!data) return;

    try {
      
      if (data.startsWith('buy_')) {
        await this.handleBuyProduct(ctx, data);
      }
      
      else if (data.startsWith('remove_')) {
        await this.handleRemoveFromCart(ctx, data);
      }
      
      else if (data.startsWith('plus_')) {
        await this.handleIncreaseQuantity(ctx, data);
      }
      
      else if (data.startsWith('minus_')) {
        await this.handleDecreaseQuantity(ctx, data);
      }
      
      else if (data.startsWith('info_')) {
        await ctx.answerCbQuery();
      }
      
      else if (data.startsWith('accept_')) {
        await this.handleAcceptOrder(ctx, data);
      }
      
      else if (data.startsWith('reject_')) {
        await this.handleRejectOrder(ctx, data);
      }
    } catch (error) {
      this.logger.error('Error handling callback', error);
      await ctx.answerCbQuery('❌ Xatolik yuz berdi');
    }
  }

  private async handleBuyProduct(ctx: any, data: string) {
    const identifier = data.replace('buy_', '');
    
    
    let product: any = null;
    
    try {
      
      if (identifier.length === 24 && /^[0-9a-fA-F]{24}$/.test(identifier)) {
        product = await this.productsService.getById(identifier);
      }
      
      
      if (!product) {
        product = await this.productsService.getByName(identifier);
      }
    } catch (error) {
      this.logger.error(`Error finding product ${identifier}:`, error);
    }
    
    if (!product) {
      this.logger.warn(`Product not found: ${identifier}`);
      return ctx.answerCbQuery('❌ Mahsulot topilmadi');
    }

    const userId = ctx.from.id;
    const cart = this.carts.get(userId) || [];

    // Check cart limits
    if (cart.length >= this.MAX_CART_ITEMS) {
      return ctx.answerCbQuery('❌ Savatcha tolgan! (maksimal 50 ta mahsulot)');
    }

    const existingItem = cart.find(c => c.product === product.name);
    
    if (existingItem) {
      if (existingItem.quantity >= this.MAX_QUANTITY_PER_ITEM) {
        return ctx.answerCbQuery('❌ Maksimal miqdor: 99 ta');
      }
      existingItem.quantity++;
      this.carts.set(userId, cart);
      await ctx.answerCbQuery(`✅ ${product.name} qo'shildi (${existingItem.quantity} ta)`);
    } else {
      cart.push({
        product: product.name,
        quantity: 1,
        price: product.price
      });
      this.carts.set(userId, cart);
      await ctx.answerCbQuery(`✅ ${product.name} qo'shildi (1 ta)`);
    }
  }

  private async handleRemoveFromCart(ctx: any, data: string) {
    const productName = data.replace('remove_', '');
    const userId = ctx.from.id;
    const cart = this.carts.get(userId) || [];
    
    const filteredCart = cart.filter(item => item.product !== productName);
    
    if (filteredCart.length === 0) {
      this.carts.delete(userId);
    } else {
      this.carts.set(userId, filteredCart);
    }
    
    await ctx.answerCbQuery(`🗑 ${productName} o'chirildi`);
    
    // Update cart display
    if (filteredCart.length === 0) {
      await ctx.editMessageText(
        '🛒 Savatcha bosh\n\nMahsulot qoshish uchun "📋 Menu" bolimiga oting.'
      );
    } else {
      await this.handleCart(ctx, true);
    }
  }

  private async handleIncreaseQuantity(ctx: any, data: string) {
    const productName = data.replace('plus_', '');
    const userId = ctx.from.id;
    const cart = this.carts.get(userId) || [];
    
    const item = cart.find(c => c.product === productName);
    if (item && item.quantity < this.MAX_QUANTITY_PER_ITEM) {
      item.quantity++;
      this.carts.set(userId, cart);
      await ctx.answerCbQuery(`✅ ${productName}: ${item.quantity} ta`);
      await this.handleCart(ctx, true);
    } else {
      await ctx.answerCbQuery('❌ Maksimal miqdor: 99 ta');
    }
  }

  private async handleDecreaseQuantity(ctx: any, data: string) {
    const productName = data.replace('minus_', '');
    const userId = ctx.from.id;
    const cart = this.carts.get(userId) || [];
    
    const item = cart.find(c => c.product === productName);
    if (item) {
      item.quantity--;
      if (item.quantity === 0) {
        const filteredCart = cart.filter(c => c.product !== productName);
        if (filteredCart.length === 0) {
          this.carts.delete(userId);
        } else {
          this.carts.set(userId, filteredCart);
        }
        await ctx.answerCbQuery(`🗑 ${productName} o'chirildi`);
      } else {
        this.carts.set(userId, cart);
        await ctx.answerCbQuery(`✅ ${productName}: ${item.quantity} ta`);
      }
      await this.handleCart(ctx, true);
    }
  }

  private async handleAcceptOrder(ctx: any, data: string) {
    if (!this.isAdmin(ctx.from.id)) {
      return ctx.answerCbQuery('❌ Ruxsat yo\'q!');
    }
    
    const orderId = data.replace('accept_', '');
    
    try {
      await ctx.answerCbQuery('✅ Buyurtma qabul qilindi');
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      
      const originalText = ctx.callbackQuery.message.text;
      await ctx.editMessageText(originalText + '\n\n✅ QABUL QILINDI');
    } catch (error) {
      this.logger.error('Error accepting order', error);
      await ctx.answerCbQuery('❌ Xatolik yuz berdi');
    }
  }

  private async handleRejectOrder(ctx: any, data: string) {
    if (!this.isAdmin(ctx.from.id)) {
      return ctx.answerCbQuery('❌ Ruxsat yo\'q!');
    }
    
    const orderId = data.replace('reject_', '');
    
    try {
      await ctx.answerCbQuery('❌ Buyurtma rad etildi');
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      
      const originalText = ctx.callbackQuery.message.text;
      await ctx.editMessageText(originalText + '\n\n❌ RAD ETILDI');
    } catch (error) {
      this.logger.error('Error rejecting order', error);
      await ctx.answerCbQuery('❌ Xatolik yuz berdi');
    }
  }

  private async handleAdminStats(ctx: any) {
    try {
      const orders = await this.ordersService.getAllOrders();
      const products = await this.productsService.getAll();
      const activeCartsCount = this.carts.size;
      
      let totalRevenue = 0;
      orders.forEach(order => totalRevenue += order.total);
      
      let text = '📊 STATISTIKA\n\n';
      text += `📦 Jami mahsulotlar: ${products.length} ta\n`;
      text += `🛍 Jami buyurtmalar: ${orders.length} ta\n`;
      text += `🛒 Faol savatlar: ${activeCartsCount} ta\n`;
      text += `💰 Jami daromad: ${totalRevenue.toLocaleString('uz-UZ')} so'm\n\n`;
      
      if (orders.length > 0) {
        const avgOrder = Math.round(totalRevenue / orders.length);
        text += `📊 O'rtacha buyurtma: ${avgOrder.toLocaleString('uz-UZ')} so'm`;
      }
      
      await ctx.reply(text);
    } catch (error) {
      this.logger.error('Error fetching stats', error);
      await ctx.reply('❌ Statistikani yuklashda xatolik');
    }
  }

  private async handleMenu(ctx: any) {
    try {
      const products = await this.productsService.getAll();
      
      if (products.length === 0) {
        return ctx.reply(
          '📋 Menu hozircha bo\'sh\n\nTez orada mahsulotlar qo\'shiladi!',
          this.getMainKeyboard(ctx.from!.id)
        );
      }
      
      const categories = [...new Set(products.map(p => p.category))];
      const buttons = categories.map(category => [category]);
      buttons.push(['◀️ Orqaga']);
      
      await ctx.reply(
        '📂 Kategoriyani tanlang:',
        Markup.keyboard(buttons).resize()
      );
    } catch (error) {
      this.logger.error('Error displaying menu', error);
      await ctx.reply('❌ Menuni yuklashda xatolik yuz berdi');
    }
  }

  private async handleCart(ctx: any, isEdit: boolean = false) {
    const cart = this.carts.get(ctx.from!.id) || [];
    
    if (cart.length === 0) {
      const message = '🛒 Savatchangiz bo\'sh\n\nMahsulot qo\'shish uchun "📋 Menu" bo\'limiga o\'ting.';
      
      if (isEdit) {
        try {
          await ctx.editMessageText(message);
        } catch (error) {
          await ctx.reply(message, this.getMainKeyboard(ctx.from!.id));
        }
      } else {
        await ctx.reply(message, this.getMainKeyboard(ctx.from!.id));
      }
      return;
    }
    
    let text = '🛒 Savatcha:\n\n';
    let total = 0;
    
    const buttons: any[] = [];
    
    cart.forEach(item => {
      const itemTotal = item.price * item.quantity;
      total += itemTotal;
      text += `📦 ${item.product}\n`;
      text += `   ${item.quantity} x ${item.price.toLocaleString('uz-UZ')} = ${itemTotal.toLocaleString('uz-UZ')} so'm\n\n`;
      
      buttons.push([
        Markup.button.callback('➖', `minus_${item.product}`),
        Markup.button.callback(`${item.product} (${item.quantity})`, `info_${item.product}`),
        Markup.button.callback('➕', `plus_${item.product}`)
      ]);
      buttons.push([
        Markup.button.callback('🗑 O\'chirish', `remove_${item.product}`)
      ]);
    });
    
    text += `💰 Jami: ${total.toLocaleString('uz-UZ')} so'm`;
    
    if (isEdit) {
      try {
        await ctx.editMessageText(text, Markup.inlineKeyboard(buttons));
      } catch (error) {
        await ctx.reply(text, Markup.inlineKeyboard(buttons));
      }
    } else {
      await ctx.reply(text, Markup.inlineKeyboard(buttons));
    }
  }

  private async handleAdminOrders(ctx: any) {
    try {
      const orders = await this.ordersService.getAllOrders();
      
      if (orders.length === 0) {
        return ctx.reply('📋 Buyurtmalar yo\'q');
      }
      
      let text = '📋 Barcha buyurtmalar:\n\n';
      orders.slice(0, 20).forEach((order, index) => {
        text += `${index + 1}. #${order.id} - ${order.username}\n`;
        text += `   💰 ${order.total.toLocaleString('uz-UZ')} so'm\n`;
        text += `   📞 ${order.phone}\n\n`;
      });
      
      if (orders.length > 20) {
        text += `\n... va yana ${orders.length - 20} ta buyurtma`;
      }
      
      await ctx.reply(text);
    } catch (error) {
      this.logger.error('Error fetching orders', error);
      await ctx.reply('❌ Buyurtmalarni yuklashda xatolik');
    }
  }

  private async sendOrderToAdmins(order: any, address: string, cart: CartItem[], user: any) {
    
    if (!this.mainAdminId) {
      this.logger.warn('Main admin not found! Order notification not sent.');
      return;
    }

    let message = '🛎 YANGI BUYURTMA!\n\n';
    message += `📝 Buyurtma: #${order.id}\n`;
    message += `👤 Mijoz: ${user.first_name || 'Noma\'lum'}`;
    if (user.username) message += ` (@${user.username})`;
    message += `\n📞 Telefon: ${order.phone}\n`;
    message += `📍 Manzil: ${address}\n\n`;
    message += `📦 Mahsulotlar:\n`;
    
    cart.forEach(item => {
      message += `   • ${item.product} x ${item.quantity} = ${(item.price * item.quantity).toLocaleString('uz-UZ')} so'm\n`;
    });
    
    message += `\n💰 Jami: ${order.total.toLocaleString('uz-UZ')} so'm`;
    
    const buttons = Markup.inlineKeyboard([
      [
        Markup.button.callback('✅ Qabul qilish', `accept_${order.id}`),
        Markup.button.callback('❌ Rad etish', `reject_${order.id}`)
      ]
    ]);
    
    try {
      await this.bot.telegram.sendMessage(this.mainAdminId, message, buttons);
      this.logger.log(`Order #${order.id} sent to admin @${this.MAIN_ADMIN_USERNAME}`);
    } catch (error) {
      this.logger.error(`Failed to send order to admin`, error);
    }
  }

  private getMainKeyboard(userId: number) {
    const isAdmin = this.isAdmin(userId);
    
    if (isAdmin) {
      
      return Markup.keyboard([
        ['📋 Menu', '📋 Buyurtmalar'],
        ['➕ Mahsulot qo\'shish', '📊 Statistika'],
        ['🛒 Savatcha', '🗑 Savatchani tozalash']
      ]).resize();
    }
    
    
    return Markup.keyboard([
      ['📋 Menu', '🛒 Savatcha'],
      ['📦 Buyurtma berish', '🗑 Savatchani tozalash']
    ]).resize();
  }

  private isAdmin(userId: number): boolean {
    return this.mainAdminId === userId;
  }

  private getText(ctx: any): string | null {
    return ctx.message?.text || null;
  }

  private isCancel(ctx: any): boolean {
    const text = this.getText(ctx);
    return text === '❌ Bekor qilish' || text === '/cancel';
  }

  private async cancelScene(ctx: any) {
    await ctx.reply(
      '❌ Bekor qilindi',
      this.getMainKeyboard(ctx.from!.id)
    );
    return ctx.scene.leave();
  }

  
  public getAdminInfo(): { username: string; id: number | null } {
    return {
      username: this.MAIN_ADMIN_USERNAME,
      id: this.mainAdminId
    };
  }

  
  public getBot(): Telegraf<BotContext> {
    return this.bot;
  }

  
  public getActiveCartsCount(): number {
    return this.carts.size;
  }

  
  public clearUserCart(userId: number): boolean {
    return this.carts.delete(userId);
  }
}