import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDb from './database/db.js';
import userRoute from './routes/userRoute.js';
import categoryRoute from './routes/categoryRoute.js';
import brandRoute from './routes/brandRoute.js';
import productRoute from './routes/productRoute.js';
import dashboardRoute from './routes/dashboardRoute.js';
import taxRoute from './routes/taxRoute.js';
import discountRoute from './routes/discountRoute.js';
import path from 'path';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

const PORT = process.env.PORT || 8080;

app.use("/user", userRoute);
app.use("/api/categories", categoryRoute);
app.use("/api/brands", brandRoute);
app.use("/api/products", productRoute);
app.use('/api/dashboard', dashboardRoute);
app.use('/api/taxes', taxRoute);
app.use('/api/discounts', discountRoute);

app.listen(PORT, () => {
  connectDb();
  console.log(`Server is running on port: ${PORT}`);
});