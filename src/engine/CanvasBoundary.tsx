import { Component } from 'react';
import type { ReactNode } from 'react';

export default class CanvasBoundary extends Component<{children:ReactNode;fallback:string},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 render(){return this.state.failed?<p className="canvas-fallback">{this.props.fallback}</p>:this.props.children}
}
