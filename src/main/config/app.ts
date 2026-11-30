import express from "express";
import setupMiddlewares from "./middlewares"
import setupRoutes from "./routes"
import { configureTrustedProxies } from './trusted-proxies'

const app = express()
configureTrustedProxies(app, process.env.TRUSTED_PROXIES)
setupMiddlewares(app)
setupRoutes(app)
export default app